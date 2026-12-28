import ts from 'typescript'
import {DeclarationScopeTree, Hashing, HashKey, Interpolator, Modifier, transformContext, VisitTree} from '../../core'
import {PartPositionType} from '../../enums'
import {TemplateBasis} from '../../lupos-ts-module'
import {canReuseValue, foldLiteral, isStaticLiteral} from '../expression'
import {notifyInputs} from '../component-input'


/** A shared comparison accumulates writes in source order before creating its block. */
interface GuardedWrites {
	guard: number | null
	condition: ts.Expression
	writes: ts.Statement[]

	/** Plain component fields sharing this comparison and the same instance. */
	inputs?: {target: ts.Identifier, names: string[]}
}


/** Code for one literal, with separate creation and per-render instructions. */
export abstract class PaintUpdateEmitter extends TemplateBasis {

	/** Factory for synthetic nodes in this transformation. */
	readonly f = transformContext.factory

	/** Hoist up to the innermost referenced constructor's declaration scope. */
	scope = DeclarationScopeTree.getTopmost()

	/** Allocate detached nodes once, then apply reactive values before connection. */
	readonly init: ts.Statement[] = []

	/** Nested makers must wait until tracking has visited the original expressions. */
	readonly lateInit: (() => ts.Statement)[] = []

	/** Statements referencing the latest values of this particular render. */
	readonly updates: (ts.Statement | GuardedWrites)[] = []

	/** Real root nodes and variable-length root fragments. */
	readonly roots: ts.Identifier[] = []

	/** Physical parts are grouped by static root, in template order. */
	private bindings: [ts.Expression, ts.Identifier][] = []

	/** Events must surround all other callbacks, including logical leaves. */
	private listeners: ts.Identifier[] = []

	/** A lone element ref can serve as the physical root's only part. */
	elementRef?: ts.Identifier

	/** A plain component needs no template if this root has no bindings. */
	private hasBindings = false

	/** Compiler-only targets determine which bindings belong to direct roots. */
	private parts: [ts.Identifier, ts.Identifier | null][] = []

	/** Omit the target for receivers that only need disposal. */
	addPart(part: ts.Identifier, target: ts.Identifier | null = null) {
		this.parts.push([part, target])
	}

	/** Only expressions that must run at the call site, in source order. */
	private inputs: (() => ts.Expression)[] = []

	/** A comparison range counts reads, including repeated uses of a shared input. */
	readonly reads: number[] = []

	/** Only share fields within a sequence of side-effect-free reads. */
	private sharedInputs = new Map<HashKey, number>()


	/** Unique identifiers local to the generated initializer. */
	private nextId = 0

	/** Hoist up to the narrowest lexical scope shared by tag and binding constructors. */
	retainReference(name: string) {
		let reference = this.getReferenceByName(name)
		if (reference) {
			let scope = DeclarationScopeTree.findClosest(reference)
			if (VisitTree.isPrecedingOf(this.scope.node, scope.node)) {
				this.scope = scope
			}

			if (ts.isImportSpecifier(reference) || ts.isImportClause(reference)) {
				Modifier.persistImport(reference)
			}
		}

		return reference
	}

	/** Only a declared receiver method can move without capturing a changing render local. */
	receiverMethod(node: ts.Expression) {
		if (ts.isPropertyAccessExpression(node) && node.expression.kind === ts.SyntaxKind.ThisKeyword
			&& ts.isIdentifier(node.name) && this.helper.symbol.resolveDeclaration(node, ts.isMethodDeclaration)
		) {
			return this.f.createPropertyAccessExpression(this.f.createIdentifier('$context'), node.name.text)
		}

		return null
	}

	/** Closed primitives and declared methods require neither a render input nor a guarded array. */
	stableArgument(node: ts.Expression) {
		return isStaticLiteral(node) ? foldLiteral(node) : this.receiverMethod(node)
	}

	/** Omit the optional constructor argument when no names are supplied. */
	bindingOptions(names: string[]) {
		return names.length
			? [this.f.createArrayLiteralExpression(names.map(name => this.f.createStringLiteral(name)))]
			: []
	}

	/** Preserve string concatenation even when the first two substitutions are numbers. */
	concatenate(strings: string[], indices: number[], text: boolean) {
		let result: ts.Expression = this.f.createStringLiteral(strings[0])

		for (let i = 0; i < indices.length; i++) {
			let value = this.value(indices[i])
			if (text && !this.scalar(indices[i])) {
				value = this.f.createBinaryExpression(value, ts.SyntaxKind.QuestionQuestionToken, this.f.createStringLiteral(''))
			}

			result = this.f.createAdd(result, value)

			if (strings[i + 1]) {
				result = this.f.createAdd(result, this.f.createStringLiteral(strings[i + 1]))
			}
		}
		return result
	}

	/** Identify values that can always render inside a text run. */
	scalar(index: number, property = false) {
		let type = this.helper.types.getMirroredType(this.valueNodes[index])
		let types = type.isUnion() ? type.types : [type]
		let mask = ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike

		if (property) {
			mask |= ts.TypeFlags.BooleanLike | ts.TypeFlags.Null | ts.TypeFlags.Undefined
		}

		return types.every(item => (item.flags & mask) !== 0)
	}

	/** Keep side effects and observed reads in the render method. */
	value(index: number, objects = false): ts.Expression {
		let node = this.valueNodes[index]

		if (ts.isIdentifier(node)) {
			let reference = this.getReferenceByName(node.text)
			if (reference && ts.isVariableDeclaration(reference) && ts.isIdentifier(reference.name)
				&& reference.initializer && ts.isVariableDeclarationList(reference.parent)
				&& (reference.parent.flags & ts.NodeFlags.Const) && ts.isSourceFile(reference.parent.parent.parent)
				&& reference.getEnd() < node.getStart()
			) {
				// Only primitive literals have no closure, temporal dependency or observable reads.
				let value = reference.initializer
				if (ts.isStringLiteralLike(value) || ts.isNumericLiteral(value)
					|| value.kind === ts.SyntaxKind.TrueKeyword || value.kind === ts.SyntaxKind.FalseKeyword
				) {
					return this.f.createIdentifier(node.text)
				}
			}
		}

		return isStaticLiteral(node, objects) ? foldLiteral(node) : this.input(index)
	}

	/** Record the source expression for interpolation after tracking has run. */
	input(index: number) {
		return this.readInput(this.valueNodes[index])
	}

	/** Emit the expression after nested template and dependency transformations. */
	expression(index: number) {
		return Interpolator.outputSelfUnique(this.valueNodes[index]) as ts.Expression
	}

	/** Match the HTML compiler's purity and structural identity rules. */
	readInput(node: ts.Expression) {
		let hash = canReuseValue(node) ? Hashing.hashNode(node).key : undefined
		return this.deferred(() => Interpolator.outputSelfUnique(node) as ts.Expression, hash)
	}

	/** Reserve an input now and produce its final syntax after visiting the literal. */
	deferred(output: () => ts.Expression, hash?: HashKey) {
		let position = hash === undefined ? undefined : this.sharedInputs.get(hash)
		if (position === undefined) {
			position = this.inputs.push(output) - 1

			if (hash === undefined) {
				this.sharedInputs.clear()
			}
			else {
				this.sharedInputs.set(hash, position)
			}
		}

		this.reads.push(position)

		return this.f.createElementAccessExpression(this.f.createIdentifier('$values'), position)
	}

	/** Avoid redundant scalar assignments, but let snapshotting setters see mutable objects. */
	assign(
		target: ts.Identifier,
		name: string,
		value: ts.Expression,
		dynamic: boolean,
		component = false,
		start?: number,
		merge = false
	) {
		let property = this.f.createPropertyAccessExpression(target, name)
		let assignment = this.f.createExpressionStatement(this.f.createAssignment(property, value))

		if (!dynamic) {
			this.init.push(assignment)
			return
		}

		let statements = [assignment]
		if (component && !merge) {
			statements.push(this.f.createExpressionStatement(notifyInputs(target, [name])))
		}

		if (start !== undefined || component) {
			let inputs = merge ? {target, names: [name]} : undefined
			this.whenChanged(start ?? this.reads.length - 1, statements, inputs)
		}
		else {
			this.updates.push(...statements)
		}
	}

	/** Compare the expression range shared by a scalar property, listener or slot. */
	whenChanged(start: number, statements: ts.Statement[], inputs?: GuardedWrites['inputs']) {
		let indices = new Set(this.reads.slice(start))
		let index = this.reads[start]
		let last = this.updates.at(-1)

		if (indices.size === 1 && last && 'guard' in last && last.guard === index
			&& last.inputs?.target === inputs?.target
		) {
			if (inputs) {
				last.inputs!.names.push(...inputs.names)
			}
			last.writes.push(...statements)
			return
		}

		let previous = this.f.createIdentifier('$previous')
		let values = this.f.createIdentifier('$values')
		let changed: ts.Expression = this.f.createLogicalNot(previous)

		for (let i of indices) {
			changed = this.f.createLogicalOr(changed, this.f.createStrictInequality(
				this.f.createElementAccessExpression(previous, i),
				this.f.createElementAccessExpression(values, i)
			))
		}

		this.updates.push({guard: indices.size === 1 ? index : null, condition: changed, writes: statements, inputs})
	}

	/** Declare a detached node or binding inside the initializer. */
	construct(name: string, args: ts.Expression[] = [], runtime = true) {
		if (runtime) {
			Modifier.addImport(name, 'lupos.paint')
		}

		let id = this.f.createIdentifier('$paint_' + this.nextId++)
		let value = this.f.createNewExpression(this.f.createIdentifier(name), undefined, args)
		this.init.push(this.declare(id, value, ts.NodeFlags.Let))

		return id
	}

	/** Collect a receiver without storing its target on the runtime binding. */
	constructPart(name: string, target: ts.Identifier, parameters: ts.Expression[], listener = false) {
		let part = this.construct(name, parameters)
		this.registerPart(part, target, listener)
		return part
	}

	/** Register in attribute order even when a binding needs its ref during initialization. */
	registerPart(part: ts.Identifier, target: ts.Identifier, listener = false) {
		if (listener) {
			this.listeners.push(part)
		}
		else {
			this.bindings.push([part, target])
		}
		this.hasBindings = true
	}

	/** Place component connection after its own refs, before descendant parts. */
	addComponent(target: ts.Identifier) {
		this.bindings.push([this.f.createPropertyAccessExpression(target, '$connectionPart'), target])
	}

	/** Each root is physically inserted or removed as one unit. */
	finishRoot(root: ts.Identifier, dynamic = false) {
		let ref = this.elementRef
		if (ref && !dynamic && !this.listeners.length && this.bindings.length === 1 && this.bindings[0][1] === root) {
			this.assign(root, '$rootPart', ref, false)
			this.addPart(ref)
		}
		else if (this.hasBindings) {
			let f = this.f
			let parts: ts.Expression[] = []
			
			for (let [part, target] of this.bindings) {
				parts.push(part, f.createNumericLiteral(target === root ? PartPositionType.DirectNode : PartPositionType.Normal))
			}

			if (dynamic) {
				let hook = f.createPropertyAccessExpression(root, '$connectionPart')
				let entry = f.createArrayLiteralExpression([hook, f.createNumericLiteral(PartPositionType.DirectNode)])
				let check = f.createCallExpression(f.createPropertyAccessExpression(root, 'isComponent'), undefined, [])
				parts.push(f.createSpreadElement(f.createConditionalExpression(check, undefined, entry, undefined, f.createArrayLiteralExpression())))
			}

			let args: ts.Expression[] = [root, parts.length ? f.createArrayLiteralExpression(parts) : f.createIdentifier('undefined')]
			if (this.listeners.length) {
				args.push(f.createArrayLiteralExpression(this.listeners.slice()))
			}

			this.addPart(this.construct('PaintRootTemplate', args))
		}

		this.elementRef = undefined
		this.bindings.length = 0
		this.listeners.length = 0
		this.hasBindings = false
	}

	/** Attach static descendants before any root enters a live scene. */
	append(parent: ts.Identifier | null, child: ts.Identifier) {
		if (parent) {
			this.init.push(this.call(parent, 'appendChild', [child]))
		}
		else {
			this.roots.push(child)
		}
	}

	/** Emit an ordinary node or binding method call. */
	call(target: ts.Expression, name: string, args: ts.Expression[]) {
		let method = this.f.createPropertyAccessExpression(target, name)
		return this.f.createExpressionStatement(this.f.createCallExpression(method, undefined, args))
	}

	/** Declare a variable at the maker or initializer scope. */
	declare(id: ts.Identifier, value: ts.Expression | undefined, flags: ts.NodeFlags) {
		let declaration = this.f.createVariableDeclaration(id, undefined, undefined, value)
		return this.f.createVariableStatement(undefined, this.f.createVariableDeclarationList([declaration], flags))
	}

	/** Hoist initialization code and leave just the current tracked inputs at the call site. */
	output(binder = false) {
		Modifier.addImport('PaintTemplateMaker', 'lupos.paint')
		Modifier.addImport('PaintCompiledTemplateResult', 'lupos.paint')

		let f = this.f

		let fields: ts.ObjectLiteralElementLike[] = [
			f.createPropertyAssignment('roots', f.createArrayLiteralExpression(this.roots)),
		]

		if (this.parts.length) {
			let roots = new Set(this.roots)
			let parts: ts.Expression[] = []

			for (let [part, target] of this.parts) {
				let position = !target ? f.createNull()
					: f.createNumericLiteral(binder || roots.has(target) ? PartPositionType.DirectNode : PartPositionType.Normal)
				
				parts.push(part, position)
			}

			fields.push(f.createPropertyAssignment('parts', f.createArrayLiteralExpression(parts)))
		}

		if (this.updates.length) {
			let updates = this.updates.map(item => {
				if (!('guard' in item)) {
					return item
				}

				let writes = item.writes
				if (item.inputs) {
					let call = notifyInputs(item.inputs.target, item.inputs.names)
					writes = [...writes, f.createExpressionStatement(call)]
				}

				return f.createIfStatement(item.condition, f.createBlock(writes, true))
			})

			fields.push(f.createPropertyAssignment('update', this.callback(['$values', '$previous'], updates)))
		}

		for (let output of this.lateInit) {
			this.init.push(output())
		}

		this.init.push(f.createReturnStatement(f.createObjectLiteralExpression(fields, true)))

		let scope = this.scope.findClosestToAddStatements()

		// Nested fragments can be hoisted farther than their parent, so names span the file.
		let maker = f.createUniqueName('$paintMaker')
		let initializer = this.callback(binder ? ['$context', '$node'] : ['$context'], this.init)
		let value = f.createNewExpression(f.createIdentifier('PaintTemplateMaker'), undefined, [initializer])

		scope.addStatements([this.declare(maker, value, ts.NodeFlags.Const)])

		let inputs = this.inputs.map(output => output())

		return f.createNewExpression(f.createIdentifier('PaintCompiledTemplateResult'), undefined, [
			maker, f.createArrayLiteralExpression(inputs), f.createThis(),
		])
	}

	/** Build the maker initializer or its update closure. */
	private callback(parameters: string[], statements: ts.Statement[]) {
		let params = parameters.map(name => this.f.createParameterDeclaration(undefined, undefined, name))
		
		return this.f.createArrowFunction(
			undefined, undefined, params, undefined, undefined, this.f.createBlock(statements, true)
		)
	}
}
