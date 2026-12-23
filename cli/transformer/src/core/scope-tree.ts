import ts from 'typescript'
import {DeclarationScopeTree, setDeclarationScopeTree, transformContext} from './global'
import {VisitTree} from './visit-tree'
import {InterpolationContentType, Interpolator} from './interpolator'
import {AccessNode, AssignmentNode, ListMap, ScopeTree} from '../lupos-ts-module'
import {definePostVisitCallback} from './visitor-callbacks'
import {defineSourceFilePrepass} from './source-file-prepass'
import {DeclarationScope} from './scope'
import {Hashing, HashKey} from './hashing'
import {mergeSubMutableState, MutableMask, MutableState, MutableConfig, testTransferable, testMutable, canTransferNode} from './helpers/mutable-state'


export {DeclarationScopeTree}


/** Replace an identifier or this keyword. */
type NodeReplacer = (
	node: ts.Identifier | ts.ThisExpression,
	closestRawNode: ts.Node,
	withinFunction: boolean
) => ts.Expression


/** Manages all the declaration scopes as a tree struct. */
export class ExtendedScopeTree extends ScopeTree<DeclarationScope> {

	/** Cache for faster visiting. */
	private nodeMutableMaskCache: WeakMap<ts.Node, MutableState> = new WeakMap()

	/** Cache assign to hash name -> assignment expression. */
	private assignmentMap?: ListMap<HashKey, AssignmentNode>

	/** All added variable names, via scope. */
	private addedVariableNames: ListMap<DeclarationScope, string> = new ListMap()

	/** Release the temporary list as soon as the first query builds the index. */
	private assignmentsToIndex: AssignmentNode[] = []

	constructor() {
		super(transformContext.helper, DeclarationScope)
	}

	/** Collect targets in child-first order before any hashing starts. */
	collectAssignment(node: ts.Node) {
		if (this.helper.assign.isAssignment(node)) {
			this.assignmentsToIndex.push(node)
		}
	}

	/** Index all writes, including later ones, only if a movement or reference query needs them. */
	private getAssignmentMap() {
		if (this.assignmentMap) {
			return this.assignmentMap
		}

		let map = new ListMap<HashKey, AssignmentNode>()

		for (let node of this.assignmentsToIndex) {
			for (let target of this.helper.assign.getToExpressions(node)) {
				map.add(Hashing.hashNode(target).key, node)
			}
		}

		this.assignmentsToIndex.length = 0
		this.assignmentMap = map
		
		return map
	}

	/** 
	 * Get the leaved scope list when walking from a scope to an ancestral scope.
	 * Note it normally includes `fromScope`, but not `toScope`.
	 */
	findWalkingOutwardLeaves(fromScope: DeclarationScope, toScope: DeclarationScope) : DeclarationScope[] {
		let scope: DeclarationScope | undefined = fromScope
		let leaves: DeclarationScope[] = []

		// Look outward for a node which can pass test.
		while (scope && scope !== toScope) {
			leaves.push(scope)
			scope = scope.parent!
		}

		return leaves
	}

	/** 
	 * Test whether can safely move a node before another node.
	 * E.g., `if {var a; a = 1}`, can't move `a = 1` to outer declaration scope.
	 */
	canSafelyMoveBeforeNode(fromNode: ts.Node, toNode: ts.Node): boolean {
		let hashed = Hashing.hashNode(fromNode)
		let fromScope = this.findClosest(fromNode)
		let toScope = toNode.parent ? this.findClosest(toNode.parent) : this.getTopmost()
		let scopesLeaves = this.findWalkingOutwardLeaves(fromScope, toScope)

		// Leaved scopes which contain any referenced variable.
		if (hashed.usedScopes.some(i => scopesLeaves.includes(i))) {
			return false
		}

		return true
	}
	
	/** Add a scope and a variable name to insert into the scope later. */
	addVariableToScope(scope: DeclarationScope, name: string) {
		this.addedVariableNames.add(scope, name)
	}

	/** Add variables to interpolator as declaration statements. */
	applyInterpolation() {
		for (let [scope, names] of this.addedVariableNames.entries()) {
			let toIndex = scope.getTargetNodeToAddStatements()

			let exps = transformContext.factory.createVariableDeclarationList(
				names.map(name => 
					transformContext.factory.createVariableDeclaration(
						transformContext.factory.createIdentifier(name),
						undefined,
						undefined,
						undefined
					)
				),
				ts.NodeFlags.Let
			)

			Interpolator.before(toIndex, InterpolationContentType.Declaration, () => exps)
		}
	}

	/** 
	 * Where later after `rawNode`, and before `beforeNode`, it will be assigned.
	 * Return the earliest assignment place.
	 */
	whereWillBeAssignedBefore(rawNode: AccessNode | ts.Identifier, beforeNode: ts.Node): AssignmentNode | undefined {
		let hashKey = Hashing.hashNode(rawNode).key
		let assignments = this.getAssignmentMap().get(hashKey)

		if (!assignments) {
			return undefined
		}

		for (let assign of assignments) {
	
			// Must assign after raw node.
			if (!VisitTree.isPrecedingOfInRunOrder(rawNode, assign)) {
				continue
			}

			// Assign before `beforeNode`.
			// For `for(;;i++) {}`, the `i++` runs after `{}`.
			if (!VisitTree.isPrecedingOfInRunOrder(assign, beforeNode)) {
				continue
			}
		
			return assign
		}

		return undefined
	}

	/** Test whether have assignment within a range. */
	hasAssignedWithinNodeRange(rawNode: AccessNode | ts.Identifier | ts.ThisExpression, withinNode: ts.Node): boolean {
		let hashKey = Hashing.hashNode(rawNode).key
		let assignments = this.getAssignmentMap().get(hashKey)

		if (!assignments) {
			return false
		}

		for (let assign of assignments) {
	
			// Assign node within node range.
			if (VisitTree.isAncestorOf(withinNode, assign)) {
				return true
			}
		}

		return false
	}

	/** Where before or after `rawNode`, it has or will be assigned. */
	haveOrWillBeAssigned(rawNode: AccessNode | ts.Identifier | ts.ThisExpression): boolean {
		let hashKey = Hashing.hashNode(rawNode).key
		return this.getAssignmentMap().hasKey(hashKey)
	}

	/** Get mutable musk from an expression represented value. */
	getMutableState(rawNode: ts.Expression): MutableState {
		if (this.nodeMutableMaskCache.has(rawNode)) {
			return this.nodeMutableMaskCache.get(rawNode)!
		}

		let mask = this.testMutableStateRecursively(rawNode, null)
		this.nodeMutableMaskCache.set(rawNode, mask)
		
		return mask
	}

	/** Test whether expression represented value is mutable. */
	testMutable(rawNode: ts.Expression, config?: MutableConfig): boolean {
		let state = this.getMutableState(rawNode)
		return testMutable(state, config)
	}

	/** Test whether can re-declare as static content to avoid updating each time. */
	testTransferable(rawNode: ts.Expression, config?: MutableConfig): boolean {
		let state = this.getMutableState(rawNode)
		return testTransferable(state, config)
	}

	private testMutableStateRecursively(rawNode: ts.Node, topmostFunction: ts.Node | null): MutableState {
		let state: MutableState = {
			mask: 0,
			hashesInsideFunction: [],
			hashesOutsideFunction: [],
		}

		// Inside of a function.
		if (!topmostFunction && transformContext.helper.isFunctionLike(rawNode)) {
			topmostFunction = rawNode
		}

		// Skip checking the library-owned node itself, but still recurse into its
		// children below. The receiver may be mutable, such as `getValues().length`.
		if (transformContext.helper.symbol.isOfTypescriptLib(rawNode)) {}

		// `this.method.bind(this)`
		else if (ts.isCallExpression(rawNode)
			&& ts.isPropertyAccessExpression(rawNode.expression)
			&& transformContext.helper.getText(rawNode.expression.name) === 'bind'
			&& transformContext.helper.symbol.resolveDeclaration(rawNode.expression.expression, transformContext.helper.isFunctionLike)
		) {
			mergeSubMutableState(state, this.testMutableStateRecursively(rawNode.expression.expression, topmostFunction))
			
			for (let arg of rawNode.arguments) {
				mergeSubMutableState(state, this.testMutableStateRecursively(arg, topmostFunction))
			}
		}

		// `a.b` or `a`
		else if (transformContext.helper.isVariableIdentifier(rawNode)
			|| transformContext.helper.access.isAccess(rawNode)
		) {
			let declaredInTopmostScope = this.isDeclaredInTopmostScope(rawNode)
			let asConst = this.isDeclaredAsConstLike(rawNode)
			let asVariable = transformContext.helper.isVariableIdentifier(rawNode)
			let asLocalVariable = asVariable && !declaredInTopmostScope
			let willBeAssigned = this.haveOrWillBeAssigned(rawNode)
			let notMutable = asConst || asVariable && !willBeAssigned

			// Mutable, here ignores situations that inside of a function.
			if (!notMutable && !topmostFunction) {
				state.mask |= MutableMask.HasLocalMutable
			}

			// Have referenced local variable within range,
			// and to be declared outside of function range.
			if (asLocalVariable
				&& (!topmostFunction
					|| !this.isDeclaredWithinNodeRange(rawNode as ts.Identifier, rawNode, topmostFunction))
			) {
				if (topmostFunction) {
					state.hashesInsideFunction.push(Hashing.hashNode(rawNode).key)
				}
				else {
					state.hashesOutsideFunction.push(Hashing.hashNode(rawNode).key)
				}

				// If will be assigned within a handler.
				if (topmostFunction && this.hasAssignedWithinNodeRange(rawNode, topmostFunction)) {
					state.mask |= MutableMask.HasLocalAssignment
				}
			}
		}

		ts.forEachChild(rawNode, (node: ts.Node) => {
			mergeSubMutableState(state, this.testMutableStateRecursively(node, topmostFunction))
		})

		return state
	}

	/** 
	 * Test whether elements of expression represented value are mutable.
	 * Note it ignores testing whether `rawNode` itself is mutable.
	 */
	testElementsMutable(rawNode: ts.Expression): boolean {

		// Elements are readonly.
		if (transformContext.helper.types.isElementsReadonly(rawNode)) {
			return false
		}

		// `a.b` or `a`, can always append elements somewhere.
		if (transformContext.helper.isVariableIdentifier(rawNode)
			|| transformContext.helper.access.isAccess(rawNode)
		) {
			return true
		}

		return false
	}

	/** 
	 * Returns whether declared variable or access node in topmost scope.
	 * For global variables like `Math` will also returns `true`.
	 */
	private isDeclaredInTopmostScope(node: ts.Identifier | AccessNode | ts.ThisExpression): boolean {
		if (!VisitTree.hasNode(node)) {
			return false
		}
		else if (transformContext.helper.access.isAccess(node)) {
			let exp = node.expression
			return this.isDeclaredInTopmostScope(exp as ts.Identifier | AccessNode | ts.ThisExpression)
		}
		else if (transformContext.helper.isThis(node)) {
			return false
		}
		else if (ts.isIdentifier(node)) {
			let declaredIn = this.findDeclared(node)
			return declaredIn ? declaredIn.isTopmost() : true
		}
		else {
			return false
		}
	}

	/** Returns whether a variable node or an access node was declared as const. */
	private isDeclaredAsConstLike(rawNode: ts.Identifier | AccessNode | ts.ThisExpression): boolean {
		if (transformContext.helper.access.isAccess(rawNode)) {
			let readonly = transformContext.helper.symbol.resolveDeclaration(rawNode, transformContext.helper.isPropertyLike) && transformContext.helper.types.isReadonly(rawNode)
			let beMethod = transformContext.helper.symbol.resolveDeclaration(rawNode, transformContext.helper.isMethodLike) && !ts.isCallExpression(rawNode.parent)

			if (!readonly && !beMethod) {
				return false
			}

			let exp = rawNode.expression
			return this.isDeclaredAsConstLike(exp as ts.Identifier | AccessNode | ts.ThisExpression)
		}
		else if (transformContext.helper.isThis(rawNode)) {
			return true
		}
		else if (ts.isIdentifier(rawNode)) {
			let scope = this.findDeclared(rawNode)
			return scope ? scope.isLocalVariableConstLike(rawNode.text) : false
		}
		else {
			return false
		}
	}

	/** Returns whether a node is declared within target node. */
	private isDeclaredWithinNodeRange(node: ts.Identifier, fromRawNode: ts.Node, targetNode: ts.Node): boolean {
		let declaredIn = this.findDeclared(node, this.findClosest(fromRawNode))
		if (!declaredIn) {
			return false
		}

		return VisitTree.isContains(targetNode, declaredIn.node)
	}


	/** 
	 * Transfer a raw or replaced node to top scope,
	 * output a new node, and a referenced variable list.
	 * 
	 * The `rawNode` mainly for searching scope.
	 * Normally the raw of `node` before interpolator outputted.
	 * 
	 * `replacer` can help to modify node when doing transfer,
	 * it replace local variables and `this` to some parameters.
	 */
	transferToTopmostScope<T extends ts.Node>(
		node: T,
		rawNode: ts.Node,
		config: MutableConfig = {},
		replacer: NodeReplacer
	): T {
		return this.transferToTopmostScopeVisitor(
			node,
			VisitTree.hasNode(node) ? node : rawNode,
			rawNode,
			config,
			replacer,
			true,
			config.withinFunction ?? false
		) as T
	}

	private transferToTopmostScopeVisitor(
		node: ts.Node,
		closestRawNode: ts.Node,
		topRawNode: ts.Node,
		config: MutableConfig,
		replacer: NodeReplacer,
		canReplaceThis: boolean,
		withinFunction: boolean
	): ts.Node {

		// Inside of a function scope.
		withinFunction ||= transformContext.helper.isFunctionLike(node)
		
		if (transformContext.helper.isVariableIdentifier(node)) {

			// Raw variable.
			// Can't rightly checking whether be variable identifier for non-raw.
			if (VisitTree.hasNode(node)) {

				// If declared in top scope, can still visit after transferred,
				// no need to replace it.

				// If declared in local scope within transferring content,
				// like variables in a local declared function,
				// will be transferred with the transferring content together.

				let isDeclaredWithinTransferring = this.isDeclaredWithinNodeRange(node, node, topRawNode)
				let shouldNotReplace = this.isDeclaredInTopmostScope(node) || isDeclaredWithinTransferring
				if (!shouldNotReplace
					&& canTransferNode(node, closestRawNode, config)
				) {
					return replacer(node, closestRawNode, withinFunction)
				}
			}

			// Non-raw identifier.
			else {
				let declaredIn = this.findDeclared(node, this.findClosest(closestRawNode))
				if (declaredIn) {
					let isDeclaredWithinTransferring = VisitTree.isContains(topRawNode, declaredIn.node)
					let shouldNotReplace = isDeclaredWithinTransferring
					if (!shouldNotReplace
						&& canTransferNode(node, closestRawNode, config)
					) {
						return replacer(node, closestRawNode, withinFunction)
					}
				}
			}
		}

		// `this`.
		else if (canReplaceThis
			&& transformContext.helper.isThis(node)
			&& canTransferNode(node, closestRawNode, config)
		) {
			return replacer(node as ts.ThisExpression, closestRawNode, withinFunction)
		}

		// If enters non-arrow function declaration, cause can't replace `this`, otherwise can.
		canReplaceThis &&= !transformContext.helper.isNonArrowFunctionLike(node)

		return ts.visitEachChild(node, (n: ts.Node) => {

			// When an access node re-generated by removing comments,
			// It's child->parent relationship broken,
			// so for `b` in `a.b`, `isVariableIdentifier` returns true.
			// Here we manually skip transferring the non variable identifier.
			if (ts.isPropertyAccessExpression(node) && n === node.name) {
				return n
			}

			return this.transferToTopmostScopeVisitor(
				n,
				VisitTree.hasNode(n) ? n : closestRawNode,
				topRawNode,
				config,
				replacer,
				canReplaceThis,
				withinFunction
			)
		}, transformContext.transformationContext)
	}
}


defineSourceFilePrepass({
	initialize: sourceFile => {
		setDeclarationScopeTree(new ExtendedScopeTree())
		DeclarationScopeTree.initialize(sourceFile)
	},
	enter: node => DeclarationScopeTree.toChild(node),
	leave: node => DeclarationScopeTree.toParent(node),
})

defineSourceFilePrepass({
	kinds: [
		ts.SyntaxKind.BinaryExpression,
		ts.SyntaxKind.PrefixUnaryExpression,
		ts.SyntaxKind.PostfixUnaryExpression,
		ts.SyntaxKind.DeleteExpression,
	],
	leave: node => DeclarationScopeTree.collectAssignment(node),
})

definePostVisitCallback(() => DeclarationScopeTree.applyInterpolation())
