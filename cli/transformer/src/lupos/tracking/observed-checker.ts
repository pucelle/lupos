import ts from 'typescript'
import {AccessNode} from '../../lupos-ts-module'
import {defineSessionState, transformContext} from '../../core'
import {isUntrackedProperty} from '../decorators/untracked'
import {TrackingPatch} from './patch'
import {ObservedStateMask} from '../decorators/types'


type ObservedState = boolean | null

interface ObservedCheckerState {
	self: WeakMap<ts.Node, ObservedState>
	elements: WeakMap<ts.Expression, ObservedState>
	iteratedElements: WeakMap<ts.Expression, ObservedState>
	declarations: WeakMap<ts.Declaration, ObservedState>
}

/** Declaration-only facts shared by accesses resolved in the same program. */
const fieldTracking = new WeakMap<ts.Program, WeakMap<readonly ts.Declaration[], boolean>>()


/** Keep recursive observation caches local to one transformed file. */
const getState = defineSessionState<ObservedCheckerState>('ObservedChecker', () => ({
	self: new WeakMap(),
	elements: new WeakMap(),
	iteratedElements: new WeakMap(),
	declarations: new WeakMap(),
}))

const SHALLOW_ARRAY_COPY_METHOD_NAMES = new Set([
	'filter',
	'slice',
	'toReversed',
	'toSorted',
	'toSpliced',
])

const SAME_ARRAY_METHOD_NAMES = new Set([
	'reverse',
	'sort',
])


/** 
 * Help to check observed state.
 * Returned values:
 * 	   true: Be Observed
 *     false: Be unObserved
 *     null: continue checking
 */
export namespace ObservedChecker {

	/** 
	 * Test whether value of an access node is mutable, like `a.b`.
	 * Normally to detect more details about the key.
	 */
	export function getSelfObserved(rawNode: ts.Node): boolean | null {
		let cache = getState().self
		let cached = cache.get(rawNode)
		if (cached !== undefined) {
			return cached
		}

		// Break recursive query cycles while computing this node.
		cache.set(rawNode, null)
		let observed = computeSelfObserved(rawNode)
		cache.set(rawNode, observed)

		return observed
	}

	/** Null excludes the access. Unresolved declarations still permit receiver-based inference. */
	function getObservableDeclarations(rawNode: AccessNode) {
		let helper = transformContext.helper
		if (helper.access.getPropertyText(rawNode).startsWith('$')) {
			return null
		}

		let declarations = helper.access.resolveAccessDeclarations(rawNode)
		let decl = declarations?.[0]
		if (decl && (helper.isMethodLike(decl) || helper.symbol.isOfTypescriptLib(rawNode, decl))) {
			return null
		}

		return declarations
	}

	/** A union may combine tracked and untracked fields. Cache the complete declaration list. */
	function allowsFieldTracking(declarations: readonly ts.Declaration[]) {
		let program = transformContext.program
		let cache = fieldTracking.get(program)
		if (!cache) {
			cache = new WeakMap()
			fieldTracking.set(program, cache)
		}

		let allowed = cache.get(declarations)
		if (allowed === undefined) {
			let decl = declarations[0]
			allowed = !isUntrackedProperty(declarations)
				&& (!decl || !ts.isAccessor(decl) || transformContext.helper.deco.getFirstName(decl) === 'computed')
			cache.set(declarations, allowed)
		}

		return allowed
	}

	function computeSelfObserved(rawNode: ts.Node): boolean | null {
		let helper = transformContext.helper

		// Must be access node.
		if (!helper.access.isAccess(rawNode)) {
			return false
		}

		// Force track.
		if (TrackingPatch.isForceTrackedAs(rawNode, ObservedStateMask.Self)) {
			return true
		}

		let declarations = getObservableDeclarations(rawNode)
		if (declarations === null || declarations && !allowsFieldTracking(declarations)) {
			return false
		}

		// TypeScript synthesizes the class prototype symbol, so it has no `readonly` declaration.
		if (!declarations && helper.access.getPropertyKey(rawNode) === 'prototype') {
			let property = helper.symbol.resolveSymbol(helper.access.getPropertyNode(rawNode), false)
			if (property && property.flags & ts.SymbolFlags.Prototype) {
				return false
			}
		}

		// Receiver readonly state can differ between accesses to the same declaration.
		if (helper.types.isReadonly(rawNode, declarations)) {
			return false
		}

		// Take `node = string[0]` as example, exp is `string`.
		let exp = rawNode.expression

		// Visiting like string index will not get observed.
		if (helper.types.isValueExpression(exp)) {
			return false
		}


		// Then resolve from access chain.
		// Normally if parent expression is observed, child is mutable.
		let elementsObserved = getElementsObserved(rawNode.expression)
		if (elementsObserved !== null) {
			return elementsObserved
		}


		// At last try to resolve from declaration.
		// Sometimes when searching from parent expression may not work
		// because it may search at a returned generic type.
		// Should re-search at access declaration resolved.
		let decl = declarations?.[0]
		if (decl
			&& helper.isPropertyLike(decl)
			&& ts.isClassLike(decl.parent)
		) {
			let declParentClassObserved = getDeclarationObserved(decl.parent)
			if (declParentClassObserved !== null) {
				return declParentClassObserved
			}
		}

		return null
	}


	/** 
	 * Returns whether an expression should be observed, which means should track
	 * the getting and setting of their sub properties.
	 * 
	 * Input expression can be:
	 * - an identifier
	 * - this
	 * - a property accessing
	 * - a new expression
	 * - a call expression
	 * - a binary expression
	 * - a conditional expression
	 * - an as expression
	 */
	export function getElementsObserved(rawNode: ts.Expression): boolean | null {
		let cache = getState().elements
		let cached = cache.get(rawNode)
		if (cached !== undefined) {
			return cached
		}

		// Break recursive query cycles while computing this node.
		cache.set(rawNode, null)
		let observed = computeElementsObserved(rawNode)
		cache.set(rawNode, observed)

		return observed
	}

	/**
	 * Returns whether values yielded from a collection have observed properties.
	 *
	 * This is intentionally independent from `getElementsObserved`: a shallow
	 * copy such as `observedList.filter(...)` is a new, unobserved array, while
	 * the objects retained in that array are still observed.
	 */
	export function getIteratedElementsObserved(rawNode: ts.Expression): boolean | null {
		let cache = getState().iteratedElements
		let cached = cache.get(rawNode)
		if (cached !== undefined) {
			return cached
		}

		cache.set(rawNode, null)
		let observed = computeIteratedElementsObserved(rawNode)
		cache.set(rawNode, observed)

		return observed
	}

	function computeIteratedElementsObserved(rawNode: ts.Expression): boolean | null {
		// A map yields pairs. Resolve the key and value separately when the pair is consumed.
		let item = getCollectionItemObserved(rawNode)
		if (item !== null) {
			return item
		}

		let directlyObserved = getElementsObserved(rawNode)
		if (directlyObserved !== null) {
			return directlyObserved
		}

		if (ts.isParenthesizedExpression(rawNode)
			|| ts.isNonNullExpression(rawNode)
			|| ts.isAsExpression(rawNode)
		) {
			return getIteratedElementsObserved(rawNode.expression)
		}

		if (ts.isIdentifier(rawNode)) {
			let decl = transformContext.helper.symbol.resolveDeclaration(rawNode)
			if (decl) {
				return getDeclarationIteratedElementsObserved(decl)
			}
		}

		if (ts.isCallExpression(rawNode)) {
			let method = getCollectionMethod(rawNode)
			if (method) {
				let {name, receiver} = method

				if (!method.array && (name === 'keys' || name === 'values')) {
					return getCollectionItemObserved(receiver, name === 'keys' ? 'key' : 'value')
				}

				if (SHALLOW_ARRAY_COPY_METHOD_NAMES.has(name) || SAME_ARRAY_METHOD_NAMES.has(name)) {
					return getIteratedElementsObserved(receiver)
				}

				if (name === 'concat') {
					let states = [
						getIteratedElementsObserved(receiver),
						...rawNode.arguments.map(getConcatArgumentElementsObserved),
					]
					return mergeObservedStates(states)
				}
			}
		}

		if (ts.isArrayLiteralExpression(rawNode)) {
			let states = rawNode.elements.map(element => {
				return ts.isSpreadElement(element)
					? getIteratedElementsObserved(element.expression)
					: getElementsObserved(element)
			})
			return mergeObservedStates(states)
		}

		if (ts.isConditionalExpression(rawNode)) {
			return mergeObservedStates([
				getIteratedElementsObserved(rawNode.whenTrue),
				getIteratedElementsObserved(rawNode.whenFalse),
			])
		}

		if (ts.isBinaryExpression(rawNode)
			&& (rawNode.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
				|| rawNode.operatorToken.kind === ts.SyntaxKind.BarBarToken
				|| rawNode.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken
			)
		) {
			return mergeObservedStates([
				getIteratedElementsObserved(rawNode.left),
				getIteratedElementsObserved(rawNode.right),
			])
		}

		return null
	}

	/** Returns the observation state of an item or a selected map or set member. */
	function getCollectionItemObserved(node: ts.Expression, part?: 'key' | 'value'): ObservedState {
		let types = transformContext.helper.types
		let type = types.typeOf(node).getNonNullableType()
		let symbol = type.getSymbol()
		let name = symbol?.name
		let map = name === 'Map' || name === 'ReadonlyMap'
		let set = name === 'Set' || name === 'ReadonlySet'

		if (map || set) {
			if (map && !part || !transformContext.helper.symbol.isOfTypescriptLib(node, symbol?.declarations?.[0])) {
				return null
			}
		}
		else if (part || !types.typeChecker.isArrayType(type)) {
			return null
		}

		// TypeScript erases the `Observed<T>` and `UnObserved<T>` aliases from the resolved type.
		let index = map && part === 'value' ? 1 : 0
		let source = getCollectionArgument(node, name, index)
		let explicit = getTypeNodeObserved(source)
		if (explicit !== null) {
			return explicit
		}

		let item = types.typeChecker.getTypeArguments(type as ts.TypeReference)[index]
		let observed = item && getTypeObserved(item)
		return observed ?? (part ? getElementsObserved(node) : null)
	}

	/** Returns the original argument of a collection declaration or constructor. */
	function getCollectionArgument(node: ts.Expression, name: string | undefined, index: number) {
		let {types, symbol} = transformContext.helper
		let source = types.getTypeNode(node)
		if (!source) {
			let decl = symbol.resolveDeclaration(node)
			let init = decl && (ts.isPropertyDeclaration(decl) || ts.isVariableDeclaration(decl))
				? decl.initializer
				: node
			return init && ts.isNewExpression(init) ? init.typeArguments?.[index] : undefined
		}

		// Nullable fields and outer markers still carry independent item annotations.
		if (ts.isUnionTypeNode(source)) {
			source = source.types.find(type => ts.isTypeReferenceNode(type) || ts.isArrayTypeNode(type))
		}
		if (source && (symbol.isImportedFrom(source, 'Observed', 'lupos')
			|| symbol.isImportedFrom(source, 'UnObserved', 'lupos'))
		) {
			source = types.getTypeNodeParameters(source)?.[0]
		}
		if (source && (ts.isArrayTypeNode(source) || types.getTypeNodeReferenceName(source)?.text === name)) {
			return types.getTypeNodeParameters(source)?.[index]
		}
		return undefined
	}

	function getDeclarationIteratedElementsObserved(decl: ts.Declaration): boolean | null {
		if (ts.isVariableDeclaration(decl) && decl.initializer) {
			return getIteratedElementsObserved(decl.initializer)
		}

		if (ts.isBindingElement(decl)) {
			let variableDecl = transformContext.helper.findOutward(decl, ts.isVariableDeclaration)
			if (variableDecl?.initializer) {
				for (let current: ts.Node = decl; current !== variableDecl; current = current.parent) {
					if (ts.isArrayBindingPattern(current.parent)) {
						return getIteratedElementsObserved(variableDecl.initializer)
					}
				}
			}
		}

		return null
	}

	function getConcatArgumentElementsObserved(rawNode: ts.Expression): boolean | null {
		let type = transformContext.helper.types.typeChecker.getTypeAtLocation(rawNode)
		return transformContext.helper.types.typeChecker.isArrayType(type)
			? getIteratedElementsObserved(rawNode)
			: getElementsObserved(rawNode)
	}

	function mergeObservedStates(states: ObservedState[]): ObservedState {
		if (states.some(state => state === true)) {
			return true
		}

		return states.length > 0 && states.every(state => state === false)
			? false
			: null
	}

	/** Whether a native map or set synchronously invokes this callback during iteration. */
	export function isMapSetForEachCallback(node: ts.Node): boolean {
		let call = node.parent
		let access = transformContext.helper.access
		if (!ts.isCallExpression(call) || call.arguments[0] !== node
			|| !access.isAccess(call.expression) || access.getPropertyKey(call.expression) !== 'forEach'
		) {
			return false
		}

		let method = getCollectionMethod(call)
		return !!method && !method.array
	}

	/** Returns the collection receiver and method, including optional calls. */
	function getCollectionMethod(rawNode: ts.CallExpression) {
		let callExp = rawNode.expression
		if (!transformContext.helper.access.isAccess(callExp)) {
			return null
		}

		let decl = transformContext.helper.symbol.resolveDeclaration(callExp, transformContext.helper.isMethodLike)
		if (!decl || !ts.isClassLike(decl.parent) && !ts.isInterfaceDeclaration(decl.parent)) {
			return null
		}

		let className = decl.parent.name?.text
		let array = className === 'Array' || className === 'ReadonlyArray'
		if (!array) {
			if (className !== 'Map' && className !== 'Set' && className !== 'ReadonlyMap' && className !== 'ReadonlySet') {
				return null
			}
			if (!transformContext.helper.symbol.isOfTypescriptLib(callExp, decl)) {
				return null
			}
		}

		return {
			array,
			name: transformContext.helper.getText(decl.name),
			receiver: callExp.expression,
		}
	}

	function computeElementsObserved(rawNode: ts.Expression): boolean | null {

		// Force track.
		if (TrackingPatch.isForceTrackedAs(rawNode, ObservedStateMask.Elements)) {
			return true
		}

		// `a.b`
		// `(a ? b : c).d`
		// `(a ?? b).b`
		if (transformContext.helper.access.isAccess(rawNode)) {
			return getAccessObserved(rawNode)
		}

		// `this`
		else if (transformContext.helper.isThis(rawNode)) {
			return getThisObserved(rawNode)
		}
		
		// `a`
		else if (ts.isIdentifier(rawNode)) {
			return getIdentifierObserved(rawNode)
		}

		// `a && b`, `a || b`, `a ?? b`, can observe only if both a & b can observe.
		else if (ts.isBinaryExpression(rawNode)) {
			if (rawNode.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
				|| rawNode.operatorToken.kind === ts.SyntaxKind.BarBarToken
				|| rawNode.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken
			) {
				return getElementsObserved(rawNode.left)
					?? getElementsObserved(rawNode.right)
			}
			else {
				return null
			}
		}

		// `(...)`
		else if (ts.isParenthesizedExpression(rawNode)) {
			return getElementsObserved(rawNode.expression)
		}

		// `...!`
		else if (ts.isNonNullExpression(rawNode)) {
			return getElementsObserved(rawNode.expression)
		}

		// `(a as Observed<{b: number}>).b`
		// `[...] as const`
		else if (ts.isAsExpression(rawNode)) {
			let typeNode = rawNode.type
			if (!typeNode) {
				return null
			}

			// `[...] as const`, all child element immutable.
			if (ts.isTypeReferenceNode(typeNode)
				&& ts.isIdentifier(typeNode.typeName)
				&& transformContext.helper.getText(typeNode.typeName) === 'const'
			) {
				return false
			}

			// If `this.prop as Prop`, this is observed but prop not,
			// will still analyze for this.
			let result = getTypeNodeObserved(typeNode)
			if (result !== null) {
				return result
			}

			return getElementsObserved(rawNode.expression)
		}

		// `a ? b : c`, can observe only if both b & c should be observed.
		else if (ts.isConditionalExpression(rawNode)) {
			return getElementsObserved(rawNode.whenTrue)
				?? getElementsObserved(rawNode.whenFalse)
		}

		// `a.b()`
		else if (ts.isCallExpression(rawNode)) {
			return getCallObserved(rawNode)
		}

		// `new a()`
		else if (ts.isNewExpression(rawNode)
			&& (ts.isIdentifier(rawNode.expression)
				|| ts.isClassExpression(rawNode.expression)
			)
		) {
			let decl = transformContext.helper.symbol.resolveDeclaration(rawNode.expression)
			if (!decl) {
				return null
			}

			return getDeclarationObserved(decl)
		}

		else {
			return null
		}
	}


	/** Whether a type node represented node should be observed. */
	function getTypeNodeObserved(typeNode: ts.TypeNode | undefined): boolean | null {
		let result: boolean | null

		if (!typeNode) {
			return null
		}

		// `A | B`
		if (ts.isUnionTypeNode(typeNode)
			|| ts.isIntersectionTypeNode(typeNode)
		) {
			for (let type of typeNode.types) {
				result = getTypeNodeObserved(type)
				if (result !== null) {
					return result
				}
			}

			return null
		}

		// An array inherits observation from its owner independently of its items.
		else if (ts.isArrayTypeNode(typeNode)) {
			return null
		}

		// `A extends B ? C : D`
		else if (ts.isConditionalTypeNode(typeNode)) {
			return getTypeNodeObserved(typeNode.trueType)
				?? getTypeNodeObserved(typeNode.falseType)
		}

		// `Observed<>`
		else if (transformContext.helper.symbol.isImportedFrom(typeNode, 'Observed', 'lupos')) {
			return true
		}

		// `UnObserved<>`
		else if (transformContext.helper.symbol.isImportedFrom(typeNode, 'UnObserved', 'lupos')) {
			return false
		}

		// Resolve from type node.
		else {
			let resolveFrom: ts.Node = typeNode

			// Resolve type reference name.
			if (ts.isTypeReferenceNode(typeNode)) {
				resolveFrom = typeNode.typeName
			}

			let decl = transformContext.helper.symbol.resolveDeclaration(resolveFrom)
			if (!decl) {
				return null
			}
			return getDeclarationObserved(decl)
		}
	}

	/** 
	 * Whether a type should be observed.
	 * A newly made `TypeNode` can't resolve symbol and declaration,
	 * so need the type observed checker.
	 */
	function getTypeObserved(type: ts.Type): boolean | null {
		let result: boolean | null

		// `A | B`, `A & B`, become observed if any is observed.
		if (type.isUnionOrIntersection()) {
			for (let t of type.types) {
				result = getTypeObserved(t)
				if (result !== null) {
					return result
				}
			}

			return null
		}

		// Inferred arrays follow the same rule as explicit array declarations.
		else if (transformContext.helper.types.typeChecker.isArrayType(type)) {
			return null
		}

		// Resolve type.
		else {
			let symbol = type.getSymbol()
			if (!symbol) {
				return null
			}

			let decl = transformContext.helper.symbol.resolveDeclarationBySymbol(symbol)
			if (!decl) {
				return null
			}

			return getDeclarationObserved(decl)
		}
	}

	/** Whether resolved declaration should be observed. */
	function getDeclarationObserved(decl: ts.Declaration): boolean | null {
		let cache = getState().declarations
		let cached = cache.get(decl)
		if (cached !== undefined) {
			return cached
		}

		// Break recursive declaration/type query cycles while computing this node.
		cache.set(decl, null)
		let observed = computeDeclarationObserved(decl)
		cache.set(decl, observed)

		return observed
	}

	function computeDeclarationObserved(decl: ts.Declaration): boolean | null {
				
		// Force track.
		if (TrackingPatch.isForceTrackedAs(decl, ObservedStateMask.Elements)) {
			return true
		}

		// Properties
		// `class A{p: Observed}` -> `this.p` and `this['p']` is observed.
		// `interface A{p: Observed}` -> `this.p` and `this['p']` is observed.
		if (transformContext.helper.isPropertyOrGetAccessor(decl)) {
			return getPropertyDeclarationObserved(decl)
		}

		// Test whether parameter declaration is observed.
		else if (ts.isParameter(decl)) {
			return getParameterDeclarationObserved(decl)
		}

		// Test whether variable declaration is observed.
		else if (ts.isVariableDeclaration(decl)) {
			return getVariableDeclarationObserved(decl)
		}

		// Test whether `[a]` or `{a}` is observed.
		// Get resolved from a variable identifier.
		else if (ts.isBindingElement(decl)) {
			return getBindingElementObserved(decl)
		}

		// Test type parameter.
		else if (ts.isTypeParameterDeclaration(decl)) {
			return getTypeNodeObserved(decl.constraint)
		}

		// Observed interface.
		else if (ts.isInterfaceDeclaration(decl)) {
			let firstDerived = transformContext.helper.objectLike.getFirstDerivedOf(decl, ['Observed', 'UnObserved'], 'lupos')
			if (firstDerived === 'Observed') {
				return true
			}
			else if (firstDerived === 'UnObserved') {
				return false
			}

			return null
		}

		// Observed class.
		else if (ts.isClassDeclaration(decl)) {
			let firstImplemented = transformContext.helper.class.getFirstImplementedOf(decl, ['Observed', 'UnObserved'], 'lupos')
			if (firstImplemented === 'Observed') {
				return true
			}
			else if (firstImplemented === 'UnObserved') {
				return false
			}

			return null
		}

		else {
			return null
		}
	}


	/** 
	 * Check whether a property or get accessor declaration should be observed.
	 * It ignores modifiers, only check declaration type.
	 */
	function getPropertyDeclarationObserved(decl: ts.PropertySignature | ts.PropertyDeclaration | ts.GetAccessorDeclaration): boolean | null {
		let result: boolean | null

		// `class A{p: Observed<...>}`
		let typeNode = decl.type
		result = getTypeNodeObserved(typeNode)
		if (result !== null) {
			return result
		}

		// Return type of declaration.
		if (ts.isGetAccessorDeclaration(decl)) {
			let returnType = transformContext.helper.types.getReturnTypeOfSignature(decl)
			if (returnType) {
				result = getTypeObserved(returnType)
				if (result !== null) {
					return result
				}
			}
		}

		if (ts.isPropertyDeclaration(decl)
			&& decl.initializer
		) {
			// `readonly prop: XXX = [...] as const`, all child element immutable.
			if (ts.isAsExpression(decl.initializer)) {
				let readonly = !!decl.modifiers?.some(m => m.kind === ts.SyntaxKind.ReadonlyKeyword)
				if (readonly
					&& ts.isTypeReferenceNode(decl.initializer.type)
					&& ts.isIdentifier(decl.initializer.type.typeName)
					&& transformContext.helper.getText(decl.initializer.type.typeName) === 'const'
				) {
					return false
				}
			}

			// `class A{p = {} as Observed}`, must not specified property type.
			if (!typeNode) {
				result = getElementsObserved(decl.initializer)
				if (result !== null) {
					return result
				}
			}
		}

		return null
	}


	/** Whether parameter declaration should be observed. */
	function getParameterDeclarationObserved(rawNode: ts.ParameterDeclaration): boolean | null {
		let result: boolean | null

		let typeNode = rawNode.type
		if (typeNode) {
			result = getTypeNodeObserved(typeNode)
			if (result !== null) {
				return result
			}
		}

		// `var a = b`, if `b` is observed, `a` is too.
		if (rawNode.initializer) {
			result = getElementsObserved(rawNode.initializer)
			if (result !== null) {
				return result
			}
		}

		// `a.map((b) => ...`, if `a` is observed, `b` is too.
		return getParameterObservedByCallBroadcasting(rawNode)
	}

	/** Broadcast observed from parent calling expression to all parameters. */
	function getParameterObservedByCallBroadcasting(rawNode: ts.ParameterDeclaration): boolean | null {

		// `a.b.map((item) => {return item.value})`
		// `a.b.map(item => item.value)`
		// `a.b.map(function(item){return item.value})`
		
		let fn = rawNode.parent
		if (!(ts.isFunctionExpression(fn)
			|| ts.isArrowFunction(fn)
		)) {
			return null
		}

		// Now enters parent scope.
		let calling = fn.parent
		if (!ts.isCallExpression(calling)) {
			return null
		}

		// `a.b.map`
		let exp = calling.expression
		if (!transformContext.helper.access.isAccess(exp)) {
			return null
		}

		// `a.b` of `a.b.map`.
		if (!transformContext.helper.access.isOfElementsAccess(exp)) {
			return null
		}

		let method = getCollectionMethod(calling)
		let parameterIndex = fn.parameters.indexOf(rawNode)
		if (method?.array) {
			let elementParameterIndices = method.name === 'reduce' || method.name === 'reduceRight'
				? [1]
				: method.name === 'sort' || method.name === 'toSorted'
					? [0, 1]
					: [0]

			if (elementParameterIndices.includes(parameterIndex)) {
				return getIteratedElementsObserved(method.receiver)
			}
		}
		else if (method?.name === 'forEach' && parameterIndex < 2) {

			// Map passes (value, key), while Set passes the same value twice.
			return getCollectionItemObserved(method.receiver, parameterIndex === 0 ? 'value' : 'key')
		}

		// Must use parent scope.
		return getElementsObserved(exp.expression)
	}


	/** Whether a variable declaration should be observed. */
	function getVariableDeclarationObserved(rawNode: ts.VariableDeclaration): boolean | null {
		// `var a = {b:1} as Observed<{b: number}>`, observed.
		// `var a: Observed<{b: number}> = {b:1}`, observed.
		// Note here: `Observed` must appear directly, reference or alias is not working.

		let result: boolean | null
		
		// `var a = b.c`.
		// Closer to declaration, so check it firstly.
		if (rawNode.initializer) {
			result = getElementsObserved(rawNode.initializer)
			if (result !== null) {
				return result
			}
		}

		let typeNode = rawNode.type
		if (typeNode) {
			result = getTypeNodeObserved(typeNode)
			if (result !== null) {
				return result
			}
		}

		// Explicit item annotations take precedence over the inferred loop variable's class.
		let iterable = getIterationSource(rawNode)
		if (iterable) {
			result = getIteratedElementsObserved(iterable)
			if (result !== null) {
				return result
			}
		}

		return getTypeObserved(transformContext.helper.types.typeOf(rawNode))
	}

	/** Returns the iterable supplying a `for...of` binding. */
	function getIterationSource(decl: ts.VariableDeclaration) {
		let list = decl.parent
		return list && ts.isVariableDeclarationList(list) && ts.isForOfStatement(list.parent)
			? list.parent.expression
			: undefined
	}

	/** Resolves the two positions of a map entry or the repeated value in `Set.entries()`. */
	function getEntryObserved(decl: ts.VariableDeclaration, index: number): ObservedState {
		let iterable = getIterationSource(decl)
		if (!iterable || index !== 0 && index !== 1) {
			return null
		}

		let method = ts.isCallExpression(iterable) && getCollectionMethod(iterable)
		let receiver = method && method.name === 'entries' ? method.receiver : iterable
		return getCollectionItemObserved(receiver, index === 0 ? 'key' : 'value')
	}

	/** Resolve renamed and computed keys against the binding's own container. */
	export function getBindingProperty(rawNode: ts.BindingElement): ts.Symbol | undefined {
		if (ts.isObjectBindingPattern(rawNode.parent) && !rawNode.dotDotDotToken) {
			let name = rawNode.propertyName ?? rawNode.name
			let checker = transformContext.helper.types.typeChecker
			let key: string | undefined
			if (ts.isComputedPropertyName(name)) {
				let type = checker.getTypeAtLocation(name.expression)
				if (type.isStringLiteral() || type.isNumberLiteral()) {
					key = String(type.value)
				}
			}
			else if (ts.isIdentifier(name) || ts.isStringLiteralLike(name) || ts.isNumericLiteral(name)) {
				key = name.text
			}

			if (key !== undefined) {
				let owner = checker.getTypeAtLocation(rawNode.parent)
				return owner.getProperty(key)
			}
		}

		return undefined
	}

	/** Test whether a binding element, like a of `{a} = ...`, `[a] = ...` should be observed. */
	function getBindingElementObserved(rawNode: ts.BindingElement): boolean | null {
		let result: boolean | null

		// A property annotation takes precedence over the binding's container.
		let property = getBindingProperty(rawNode)?.valueDeclaration
		if (property && transformContext.helper.isPropertyOrGetAccessor(property)) {
			result = getDeclarationObserved(property)
			if (result !== null) {
				return result
			}
		}

		let decl = transformContext.helper.findOutward(rawNode, ts.isVariableDeclaration)
		if (!decl) {
			return null
		}

		if (ts.isArrayBindingPattern(decl.name) && !rawNode.dotDotDotToken) {
			if (decl.initializer) {
				return getIteratedElementsObserved(decl.initializer)
			}

			result = getEntryObserved(decl, decl.name.elements.indexOf(rawNode))
			if (result !== null) {
				return result
			}
		}

		result = getVariableDeclarationObserved(decl)
		if (result !== null) {
			return result
		}

		// Would better if we walk to variable declaration and collect keys,
		// and then walk down follow keys at initializer.
		// Here we simply assume there would be very few deconstructed assignment elements.
		for (let item of transformContext.helper.variable.walkDeconstructedDeclarationItems(decl)) {
			if (item.node.parent === rawNode) {
				if (item.initializer) {
					result = typeof item.keys[0] === 'number'
						? getIteratedElementsObserved(item.initializer)
						: getElementsObserved(item.initializer)
					if (result !== null) {
						return result
					}
				}
			}
		}

		return null
	}


	/** 
	 * Returns whether a property accessing should be observed, for internal use only.
	 * `visitElements` specifies whether are visiting parent node of original to determine observed.
	 */
	function getAccessObserved(rawNode: AccessNode): boolean | null {
		let result: boolean | null

		let declarations = getObservableDeclarations(rawNode)
		if (declarations === null || transformContext.helper.types.isElementsReadonly(rawNode)) {
			return false
		}

		let decl = declarations?.[0]
		if (decl) {

			// Property declaration has specified as observed type or initializer is observed.
			result = getDeclarationObserved(decl)
			if (result !== null) {
				return result
			}
		}

		// Indexed access to a named entry uses the same positions as destructuring.
		if (ts.isElementAccessExpression(rawNode) && ts.isIdentifier(rawNode.expression)
			&& ts.isNumericLiteral(rawNode.argumentExpression)
		) {
			let entry = transformContext.helper.symbol.resolveDeclaration(rawNode.expression, ts.isVariableDeclaration)
			if (entry) {
				result = getEntryObserved(entry, Number(rawNode.argumentExpression.text))
				if (result !== null) {
					return result
				}
			}
		}

		// Generic property declarations retain T,
		// the access type has its actual substitution.
		let type = transformContext.helper.types.typeChecker.getTypeAtLocation(rawNode)
		result = getTypeObserved(type)
		if (result !== null) {
			return result
		}

		// Take type, e.g., for `node = a.b.c`, exp is `a.b`.
		let exp = rawNode.expression

		// Visiting like string index will not get observed.
		if (transformContext.helper.types.isValueExpression(exp)) {
			return false
		}

		// `items[0]` returns a child value. A derived collection may itself be
		// unobserved while still retaining observed child objects.
		if (ts.isElementAccessExpression(rawNode)) {
			result = getIteratedElementsObserved(exp)
			if (result !== null) {
				return result
			}
		}

		return getElementsObserved(exp)
	}


	/** Test whether this is observed. */
	function getThisObserved(rawNode: ts.ThisExpression): boolean | null {
		let result: boolean | null

		// May resolve to this parameter, class declaration name.
		let decl = transformContext.helper.symbol.resolveDeclaration(rawNode)
		if (decl) {
			result = getDeclarationObserved(decl)
			
			if (result !== null) {
				return result
			}
		}

		// A contextual `this: T` declaration may resolve only through its instantiated type.
		let type = transformContext.helper.types.typeChecker.getTypeAtLocation(rawNode)
		return getTypeObserved(type)
	}


	/** Check whether an identifier should be observed. */
	function getIdentifierObserved(rawNode: ts.Identifier): boolean | null {

		// May resolve to variable declaration, parameter declaration.
		let decl = transformContext.helper.symbol.resolveDeclaration(rawNode)
		if (!decl) {
			return null
		}

		return getDeclarationObserved(decl)
	}

	
	/** Returns whether a call expression returned result should be observed. */
	function getCallObserved(rawNode: ts.CallExpression): boolean | null {
		let result: boolean | null

		let callExp = rawNode.expression
		let signature = transformContext.helper.types.typeChecker.getResolvedSignature(rawNode)
		let declaration = signature?.declaration
		let decl = declaration && !ts.isJSDocSignature(declaration)
			? declaration
			: transformContext.helper.symbol.resolveDeclaration(callExp, transformContext.helper.isFunctionLike)
		if (!decl) {
			return null
		}

		// Test call method returned type node.
		let returnTypeNode = decl.type
		if (returnTypeNode) {
			result = getTypeNodeObserved(returnTypeNode)
			if (result !== null) {
				return result
			}
		}

		// Test call method returned type.
		let returnType = transformContext.helper.types.getReturnTypeOfSignature(decl)
		if (returnType) {
			result = getTypeObserved(returnType)
			if (result !== null) {
				return result
			}
		}

		let method = getCollectionMethod(rawNode)
		if (!method) {
			return null
		}

		if (!method.array && method.name === 'get') {
			return getCollectionItemObserved(method.receiver, 'value')
		}
		if (transformContext.helper.access.isAccess(callExp)
			&& transformContext.helper.access.isOfSingleElementReadAccess(callExp)
		) {
			return getIteratedElementsObserved(method.receiver)
		}
		if (SAME_ARRAY_METHOD_NAMES.has(method.name)) {
			return getElementsObserved(method.receiver)
		}

		return null
	}
}
