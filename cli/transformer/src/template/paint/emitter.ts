import ts from 'typescript'
import {DeclarationScopeTree, Hashing, HashKey, Interpolator, Modifier, Packer, transformContext, VisitTree} from '../../core'
import {ObservedChecker, TrackingAreaTree, TrackingAreaTypeMask, TrackingPatch} from '../../lupos'
import {getControlValueIndex, getPaintCacheIndex, getPaintContentType, getPaintBindingArguments, getPaintRefAssignment, getPaintSlotName, rendersPaintContent, getPaintElementInfo, isPaintBinding, PAINT_INTERNAL_BINDINGS, HTMLAttribute, HTMLNode, HTMLNodeType, parseForHeader, parseForKey, parseForRenderer, TemplateBasis, TemplateSlotPlaceholder, trimText} from '../../lupos-ts-module'
import {canReuseValue, foldLiteral, isStaticLiteral, fixedEntries} from '../expression'
import {getExplicitProperties, hasBindingReference, trackMembersOf} from '../props'
import {trackBranches, trackLoop} from '../control-tracking'


/** Shared classification used for constructor and property emission. */
type PaintElementInfo = ReturnType<typeof getPaintElementInfo>


/** A shared comparison accumulates writes in source order before creating its block. */
interface GuardedWrites {
	guard: number | null
	condition: ts.Expression
	writes: ts.Statement[]
}


/** Code for one literal, with separate creation and per-render instructions. */
export class PaintTemplateEmitter extends TemplateBasis {

	/** Factory for synthetic nodes in this transformation. */
	private f = transformContext.factory

	/** Hoist up to the innermost referenced constructor's declaration scope. */
	private scope = DeclarationScopeTree.getTopmost()

	/** Allocate detached nodes once, then apply reactive values before connection. */
	private init: ts.Statement[] = []

	/** Nested makers must wait until tracking has visited the original expressions. */
	private lateInit: (() => ts.Statement)[] = []

	/** Statements referencing the latest values of this particular render. */
	private updates: (ts.Statement | GuardedWrites)[] = []

	/** Real root nodes and variable-length root fragments. */
	private roots: ts.Identifier[] = []

	/** Bindings requiring cleanup when the template is discarded. */
	private parts: ts.Identifier[] = []

	/** Only expressions that must run at the call site, in source order. */
	private inputs: (() => ts.Expression)[] = []

	/** A comparison range counts reads, including repeated uses of a shared input. */
	private reads: number[] = []

	/** Only share fields within a sequence of side-effect-free reads. */
	private sharedInputs = new Map<HashKey, number>()


	/** Unique identifiers local to the generated initializer. */
	private nextId = 0

	/** Read the original tree before any tracking replacements have been applied. */
	parse() {
		this.children(this.root, null)
	}

	/** Group adjacent alternatives before emitting their lazy expressions. */
	private children(node: HTMLNode, parent: ts.Identifier | null, children = node.children) {
		for (let i = 0; i < children.length; i++) {
			let child = children[i]
			if (child.tagName === 'lu:if') {
				let branches = [child]
				while (children[i + 1]?.tagName === 'lu:elseif') {
					branches.push(children[++i])
				}
				if (children[i + 1]?.tagName === 'lu:else') {
					branches.push(children[++i])
				}

				this.conditional(branches, parent)
			}
			else if (child.tagName === 'lu:switch') {
				let selector = getControlValueIndex(child)
				let cases = child.children.filter(item => item.tagName === 'lu:case' || item.tagName === 'lu:default')
				if (selector !== null) {
					this.conditional(cases, parent, child, selector)
				}
			}
			else if (child.tagName === 'lu:keyed') {
				this.keyed(child, parent)
			}
			else if (child.tagName === 'lu:cache') {
				let index = getPaintCacheIndex(child)
				if (index !== null) {
					let slot = this.contentSlot(parent)
					this.updateBlock('CacheBlock', slot, [this.input(index)])
				}
			}
			else if (child.tagName === 'lu:await') {
				this.awaitContent(child, parent)
			}
			else if (child.tagName === 'lu:for') {
				this.loop(child, parent)
			}
			else if (child.tagName === 'slot') {
				this.outlet(child, parent)
			}
			else if (child.type === HTMLNodeType.Tag) {
				this.element(child, parent)
			}
			else if (child.type === HTMLNodeType.Text) {
				this.contentNode(child, parent)
			}
		}
	}

	/** Nested makers share lexical values and source mappings with the outer literal. */
	private nested() {
		return new PaintTemplateEmitter(
			'paint', this.node, this.content, this.root, this.valueNodes,
			this.positionMapper, this.scopeTree, this.helper
		)
	}

	/** Compile an independently retained sequence of children. */
	private fragment(node: HTMLNode) {
		let emitter = this.nested()
		emitter.children(node, null)
		return emitter
	}

	/** The selector is evaluated once and each successive case stays lazy. */
	private conditional(
		branches: HTMLNode[],
		parent: ts.Identifier | null,
		control = branches[0],
		selector?: number
	) {
		let conditions = branches.map(getControlValueIndex)
		let cache = control.attrs?.some(attr => attr.name === 'cache')

		trackBranches(this.node, this.valueNodes, conditions, branches.map(branch => branch.getContentString()))

		let bodies = branches.map(branch => branch.children.length ? this.fragment(branch) : null)
		
		let value = this.deferred(() => {
			let subject = selector === undefined ? null : this.f.createUniqueName('$switch')
			let checks = conditions.map(index => {
				if (index === null) {
					return this.f.createNull()
				}

				let test = this.expression(index)
				return subject ? this.f.createStrictEquality(subject, test) : test
			})

			let results = bodies.map(body => body?.output() ?? this.f.createNull())
			if (conditions.at(-1) !== null) {
				results.push(this.f.createNull())
			}

			let result = Packer.toConditionalExpression(checks, results)
			if (!subject) {
				return result
			}

			let parameter = this.f.createParameterDeclaration(undefined, undefined, subject)
			let select = this.f.createArrowFunction(undefined, undefined, [parameter], undefined, undefined, result)
			return this.f.createCallExpression(select, undefined, [this.expression(selector!)])
		})

		let slot = this.contentSlot(parent, cache ? null : 'TemplateResult')
		if (cache) {
			this.updateBlock(selector === undefined ? 'CacheableIfBlock' : 'CacheableSwitchBlock', slot, [value])
		}
		else {
			this.updates.push(this.call(slot, 'update', [value]))
		}
	}

	/** Give the keyed body an independent maker even for a single child. */
	private keyed(node: HTMLNode, parent: ts.Identifier | null) {
		let index = getControlValueIndex(node)
		if (index === null) {
			return
		}

		let slot = this.contentSlot(parent)
		let body = this.fragment(node)
		let args: ts.Expression[] = [this.input(index), this.deferred(() => body.output())]

		let cache = node.attrs?.some(attr => attr.name === 'cache')
		this.updateBlock(cache ? 'CacheableKeyedBlock' : 'KeyedBlock', slot, args)
	}

	/** The shared block owns its retained branches. Placement belongs to the paint slot. */
	private updateBlock(name: string, slot: ts.Identifier, args: ts.Expression[]) {
		let block = this.construct('Paint' + name, [slot])
		this.parts.push(block)
		this.updates.push(this.call(block, 'update', args))
	}

	/** A list marker participates in the Lupos queue and owns all rows before it. */
	private loop(node: HTMLNode, parent: ts.Identifier | null) {
		let header = parseForHeader(node, this.valueNodes, this.helper)
		let renderer = parseForRenderer(node)
		let key = parseForKey(node)

		let source = header?.iterableIndex ?? renderer?.iterableIndex
		if (source === undefined) {
			return
		}

		trackLoop(this.node, this.valueNodes, header, renderer, key?.valueIndex ?? null, node.getContentString(), false)

		let block = this.construct('PaintForBlock', [this.f.createIdentifier('$context')])
		let data = this.input(source)
		if (key) {
			let selector = key.valueIndex === null ? this.f.createStringLiteral(key.property ?? '')
				: this.stableArgument(this.valueNodes[key.valueIndex])
			let output = selector ? this.init : this.updates
			output.push(this.call(block, 'updateKey', [selector ?? this.input(key.valueIndex!)]))
		}

		if (header) {
			let body = this.fragment(node)
			let names = [header.bindingName]
			if (header.indexName) {
				names.push(header.indexName)
			}

			let params = names.map(name => this.f.createParameterDeclaration(undefined, undefined, name))
			let locals = new Set(header.names.map(name => name.text))
			let indices = TemplateSlotPlaceholder.getSlotIndices(node.getContentString()) ?? []
			if (body.scope.isTopmost() && ts.isIdentifier(header.bindingName)
				&& indices.every(index => this.usesOnlyRow(this.valueNodes[index], locals))) {

				// The shared loop calls the renderer with the original template receiver.
				this.lateInit.push(() => {
					let render = this.f.createFunctionExpression(undefined, undefined, undefined, undefined,
						params, undefined, this.f.createBlock([this.f.createReturnStatement(body.output())], true))
					return this.call(block, 'updateRenderFn', [render])
				})
			}
			else {
				let render = this.deferred(() =>
					this.f.createArrowFunction(undefined, undefined, params, undefined, undefined, body.output()))
				this.updates.push(this.call(block, 'updateRenderFn', [render]))
			}
		}
		else {
			let index = renderer!.rendererIndex
			let method = this.receiverMethod(this.valueNodes[index])
			let output = method ? this.init : this.updates
			output.push(this.call(block, 'updateRenderFn', [method ?? this.input(index)]))
		}

		this.parts.push(block)
		this.append(parent, block)
		this.updates.push(this.call(block, 'updateData', [data]))
	}

	/** Enclosing loop names and render locals must remain in the original closure. */
	private usesOnlyRow(node: ts.Node, locals: Set<string>): boolean {
		if (ts.isIdentifier(node)) {
			return locals.has(node.text)
				|| ts.isPropertyAccessExpression(node.parent) && node.parent.name === node
		}

		if (ts.isPrivateIdentifier(node) || node.kind === ts.SyntaxKind.SuperKeyword || ts.isFunctionLike(node)
			|| ts.isTaggedTemplateExpression(node) || ts.isAwaitExpression(node)) {
			return false
		}

		return !ts.forEachChild(node, child => !this.usesOnlyRow(child, locals))
	}

	/** Closed primitives and declared methods require neither a render input nor a guarded array. */
	private stableArgument(node: ts.Expression) {
		return isStaticLiteral(node) ? foldLiteral(node) : this.receiverMethod(node)
	}

	/** A pending fragment shares the same movable range as the resolved value. */
	private awaitContent(node: HTMLNode, parent: ts.Identifier | null) {
		let index = getControlValueIndex(node)
		if (index === null) {
			return
		}

		let block = this.construct('PaintAwaitBlock')
		this.parts.push(block)
		this.append(parent, block)
		let promise = this.input(index)
		let pending = node.children.length ? this.fragment(node) : null
		let value = pending ? this.deferred(() => pending.output()) : this.f.createNull()
		this.updates.push(this.call(block, 'update', [promise, value]))
	}

	/** Fallback inputs are evaluated only for a missing name. */
	private outlet(node: HTMLNode, parent: ts.Identifier | null) {
		let slot = this.contentSlot(parent)
		let name = this.f.createStringLiteral(getPaintSlotName(node, true))
		let fallback: ts.Expression = this.f.createNull()

		if (node.children.length) {
			trackBranches(this.node, this.valueNodes, [null], [node.getContentString()])
			let body = this.fragment(node)

			let optional = this.f.createToken(ts.SyntaxKind.QuestionDotToken)
			let projection = this.f.createPropertyAccessChain(this.f.createThis(), optional, '$projection')
			let has = this.f.createPropertyAccessChain(projection, optional, 'has')
			
			fallback = this.deferred(() => this.f.createConditionalExpression(
				this.f.createCallChain(has, undefined, undefined, [name]),
				undefined, this.f.createNull(), undefined, body.output()
			))
		}

		this.updates.push(this.call(slot, 'project', [this.f.createIdentifier('$context'), fallback, name]))
	}

	/** Place a stable boundary in a group or contribute a variable-length root fragment. */
	private contentSlot(parent: ts.Identifier | null, kind: string | null = null) {
		let marker = this.construct('PaintComment')
		let args: ts.Expression[] = parent ? [parent, marker] : []
		
		if (kind) {
			Modifier.addImport('SlotContentType', 'lupos')
			if (!parent) {
				args.push(this.f.createNull(), this.f.createNull())
			}
			args.push(this.f.createPropertyAccessExpression(this.f.createIdentifier('SlotContentType'), kind))
		}

		let slot = this.construct('PaintTemplateSlot', args)
		this.parts.push(slot)

		if (!parent) {
			this.roots.push(slot)
		}

		this.append(parent, marker)
		return slot
	}

	/** Resolve lexical constructors, retaining imports used exclusively as tags. */
	private element(node: HTMLNode, parent: ts.Identifier | null) {
		let name = node.tagName!
		
		let info = getPaintElementInfo(this, node)
		if (info.index !== null) {
			this.dynamicElement(node, parent, info)
			return
		}

		if (!/^[A-Z][$\w]*$/.test(name)) {
			return
		}

		this.retainReference(name)
		let target = this.construct(name, [], false)
		this.attributes(node, target, info)

		let children = info.children
		if (info.text && children.length) {
			this.text(target, children.map(child => child.text).join(''))
		}
		else if (children.length && info.component && rendersPaintContent(this, info.declarations[0])) {
			let projection = this.construct('PaintProjection', [target])
			this.parts.push(projection)
			this.updates.push(this.call(projection, 'update', [this.projection(node)]))
		}
		else {
			this.children(node, target)
		}

		this.append(parent, target)
	}

	/** Hoist up to the narrowest lexical scope shared by tag and binding constructors. */
	private retainReference(name: string) {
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
	}

	/** Keep contiguous runs in source order, even when one name occurs several times. */
	private projection(node: HTMLNode) {
		if (!node.children.some(child => getPaintSlotName(child))) {
			let body = this.fragment(node)
			return this.deferred(() => body.output())
		}

		let groups: {name: string, children: HTMLNode[]}[] = []
		for (let child of node.children) {
			if (child.type === HTMLNodeType.Comment || child.type === HTMLNodeType.Text && !child.text?.trim()) {
				continue
			}

			let name = getPaintSlotName(child)
			let group = groups.at(-1)
			if (group?.name === name) {
				group.children.push(child)
			}
			else {
				groups.push({name, children: [child]})
			}
		}

		let runs = groups.map(({name, children}) => {
			let body = this.nested()
			body.children(node, null, children)
			return {name, body}
		})

		return this.deferred(() => this.f.createArrayLiteralExpression(runs.map(({name, body}) => {
			return this.f.createArrayLiteralExpression([this.f.createStringLiteral(name), body.output()])
		})))
	}

	/** Bind a runtime constructor to the same compiled setters and events as a static tag. */
	private dynamicElement(node: HTMLNode, parent: ts.Identifier | null, info: PaintElementInfo) {
		let slot = this.contentSlot(parent)
		let block = this.construct('PaintDynamicComponentBlock', [slot])
		let binder = this.nested()
		let target = this.f.createIdentifier('$node')
		
		binder.attributes(node, target, info)

		let args = [this.input(info.index!), this.deferred(() => binder.output(true))]
		if (info.text && info.children.length) {
			binder.text(target, info.children.map(child => child.text).join(''))
		}
		else if (info.children.length) {
			args.push(this.projection(node))
		}

		this.parts.push(block)
		this.updates.push(this.call(block, 'update', args))
	}

	/** Only a declared receiver method can move without capturing a changing render local. */
	private receiverMethod(node: ts.Expression) {
		if (ts.isPropertyAccessExpression(node) && node.expression.kind === ts.SyntaxKind.ThisKeyword
			&& ts.isIdentifier(node.name) && this.helper.symbol.resolveDeclaration(node, ts.isMethodDeclaration)) {
			return this.f.createPropertyAccessExpression(this.f.createIdentifier('$context'), node.name.text)
		}

		return null
	}

	/** Compile the same input assignments for either constructor form. */
	private attributes(node: HTMLNode, target: ts.Identifier, info: PaintElementInfo) {
		let previous: ts.Identifier | undefined
		let entries: ts.Expression[] = []

		// Flush before another listener so registration order remains lexical.
		let flush = () => {
			if (entries.length) {
				let group = this.construct('PaintEvents', [
					target, this.f.createIdentifier('$context'), this.f.createArrayLiteralExpression(entries),
				])
				this.parts.push(group)
				entries = []
			}
		}

		for (let attr of node.attrs ?? []) {
			if (attr.name.startsWith('@') && attr.value && !attr.quoted && TemplateSlotPlaceholder.isCompleteSlotIndex(attr.value)) {
				let index = TemplateSlotPlaceholder.getUniqueSlotIndex(attr.value)
				let method = index === null ? null : this.receiverMethod(this.valueNodes[index])
				if (method) {
					let [name, ...modifiers] = attr.name.slice(1).split('.')
					entries.push(this.f.createStringLiteral(name), method, ...this.bindingOptions(modifiers))
					continue
				}

				flush()
			}
			else if (isPaintBinding(attr.name)) {
				flush()
			}

			if (attr.name === ':ref' || attr.name === ':ref.binding') {
				this.reference(target, attr, attr.name === ':ref.binding' ? previous : undefined)
			}
			else if (isPaintBinding(attr.name)) {
				let excluded: string[] = []

				if (attr.name === ':props' || attr.name === '?:props') {
					excluded = getExplicitProperties(node)
					if (info.text && info.children.length) {
						excluded.push('text')
					}
				}

				if (attr.name === ':props' && !hasBindingReference(node, attr)
					&& this.fixedProps(target, attr, excluded)) {
					continue
				}

				previous = this.binding(target, attr, excluded)
			}
			else {
				this.attribute(target, attr, info)
			}
		}

		flush()
	}

	/** Fixed keys need disposal but no conditional part, argument array or per-render enumeration. */
	private fixedProps(target: ts.Identifier, attr: HTMLAttribute, excluded: string[]): boolean {
		let index = attr.value && TemplateSlotPlaceholder.getUniqueSlotIndex(attr.value)
		if (typeof index !== 'number') {
			return false
		}

		let inputs = fixedEntries(this.valueNodes[index], excluded)
		if (!inputs) {
			return false
		}

		if (!inputs.length) {
			return true
		}

		let binding = this.construct('PaintPropsBinding', [target, this.f.createIdentifier('$context')])
		this.parts.push(binding)

		// Preserve write order and compare against the actual target on each update.
		let output = inputs.every(item => isStaticLiteral(item.value)) ? this.init : this.updates
		for (let {name, value} of inputs) {
			let input = isStaticLiteral(value) ? foldLiteral(value)
				: this.readInput(value)
			output.push(this.call(binding, '$set', [this.f.createStringLiteral(name), input]))
		}

		return true
	}


	/** Publish the attached node or the preceding lexical binding on connection. */
	private reference(target: ts.Identifier, attr: HTMLAttribute, source?: ts.Identifier) {
		let index = attr.value && TemplateSlotPlaceholder.getUniqueSlotIndex(attr.value)
		if (typeof index !== 'number') {
			return
		}

		let args = [target, this.f.createIdentifier('$context')]
		if (source) {
			args.push(source)
		}

		let binding = this.construct('PaintRefBinding', args)
		this.parts.push(binding)
		let destination = getPaintRefAssignment(this, this.valueNodes[index])

		if (!destination) {
			this.updates.push(this.call(binding, 'update', [this.input(index)]))
			return
		}

		let access = this.helper.access.isAccess(destination)
		if (access && ObservedChecker.getSelfObserved(destination)) {
			TrackingPatch.ignore(destination)
			TrackingPatch.addCustomTracking(destination, 'set')
		}

		let parameter = this.f.createUniqueName('$ref')

		let setter = this.f.createFunctionExpression(undefined, undefined, undefined, undefined,
			[this.f.createParameterDeclaration(undefined, undefined, parameter)], undefined,
			this.f.createBlock([
				this.f.createExpressionStatement(this.f.createAssignment(destination, parameter)),
				...Packer.toStatements(TrackingPatch.outputIsolatedTracking(destination, 'set')),
			], true)
		)

		// Only a direct receiver property is independent of local render scope.
		if (ts.isPropertyAccessExpression(destination) && destination.expression.kind === ts.SyntaxKind.ThisKeyword) {
			this.init.push(this.call(binding, 'update', [setter]))
		}
		else {
			this.updates.push(this.call(binding, 'update', [this.deferred(() => setter)]))
		}
	}

	/** Bind a typed property or an EventFirer event to the node itself. */
	private attribute(target: ts.Identifier, attr: HTMLAttribute, info: PaintElementInfo) {
		let name = attr.name.slice(1)
		if (attr.name.startsWith('@')) {
			if (!attr.value || attr.quoted || !TemplateSlotPlaceholder.isCompleteSlotIndex(attr.value)) {
				return
			}

			let index = TemplateSlotPlaceholder.getUniqueSlotIndex(attr.value)!
			let [event, ...modifiers] = name.split('.')
			
			let binding = this.construct('PaintEventBinding', [
				target, this.f.createStringLiteral(event), this.f.createIdentifier('$context'),
				...this.bindingOptions(modifiers),
			])

			this.parts.push(binding)
			this.assign(binding, 'handler', this.input(index), true, false, this.reads.length - 1)
		}
		else if (attr.name.startsWith('.') && /^[$A-Z_a-z][$\w]*$/.test(name)) {
			let parsed = TemplateSlotPlaceholder.parseTemplateContent(attr.value ?? '', attr.quoted)
			let indices = parsed.valueIndices?.map(value => value.index) ?? []
			let strings = parsed.strings?.map(value => value.text)
			let start = this.reads.length
			let value: ts.Expression

			if (attr.value === null) {
				value = this.f.createTrue()
			}
			else if (!strings) {
				value = this.value(indices[0], name === 'layout')

				// Snapshotting setters need an assignment even when the input object is mutated in place.
				if (name === 'layout') {
					trackMembersOf(this.valueNodes[indices[0]])
				}
			}
			else {
				value = this.concatenate(strings, indices, false)
			}

			let dynamic = this.reads.length > start
			let primitive = !!strings || indices.length === 1 && this.scalar(indices[0], true)

			// Accessors perform their own invalidation. Plain observed inputs need a write notification.
			let field = info.component && info.declarations.some(item => this.helper.class.getProperty(item, name, true))
			this.assign(target, name, value, dynamic, !!field, primitive ? start : undefined)
		}
	}

	/** Omit the optional constructor argument when no names are supplied. */
	private bindingOptions(names: string[]) {
		return names.length ? [this.f.createArrayLiteralExpression(names.map(name => this.f.createStringLiteral(name)))] : []
	}

	/** Bind a lexical constructor and evaluate guarded arguments only while active. */
	private binding(target: ts.Identifier, attr: HTMLAttribute, excluded: string[]) {
		let conditional = attr.name.startsWith('?')
		let [name, ...modifiers] = attr.name.slice(conditional ? 2 : 1).split('.')
		let internal = PAINT_INTERNAL_BINDINGS[name]
		if (internal) {
			Modifier.addImport(internal.name, 'lupos.paint')
		}
		else {
			this.retainReference(name)
		}

		let parameters: ts.Expression[] = [
			this.f.createIdentifier(internal?.name ?? name), target, this.f.createIdentifier('$context'),
		]

		parameters.push(...this.bindingOptions(name === 'props' ? excluded : modifiers))

		let binding = this.construct('PaintPartDelegator', parameters)
		this.parts.push(binding)
		let parsed = TemplateSlotPlaceholder.parseTemplateContent(attr.value ?? '', attr.quoted)
		let index = parsed.valueIndices?.[0]?.index
		let start = this.reads.length
		let args: ts.Expression
		let compare = false

		if (attr.value === null || parsed.strings || index === undefined) {
			let value = attr.value === null ? this.f.createTrue() : this.concatenate(
				parsed.strings?.map(item => item.text) ?? [''],
				parsed.valueIndices?.map(item => item.index) ?? [],
				false
			)
			args = this.f.createArrayLiteralExpression([value])
			compare = true
		}
		else {
			let values = getPaintBindingArguments(this, this.valueNodes[index])
			
			if (name === 'props' && values.length) {
				trackMembersOf(values[values.length - 1])
			}

			if (conditional && name === 'props' && values.length === 2 && isStaticLiteral(values[1], true) && fixedEntries(values[1])) {
				let bag = this.f.createUniqueName('$props')
				this.init.push(this.declare(bag, values[1], ts.NodeFlags.Const))
				let guard = this.deferred(() => Interpolator.outputSelfUnique(values[0]) as ts.Expression)
				this.updates.push(this.call(binding, 'update', [guard, bag]))
				return binding
			}

			// Never evaluate guarded render expressions until the condition is true.
			if (conditional && values.length) {
				let rest = values.slice(1).map(node => this.stableArgument(node))
				if (rest.every(item => item !== null)) {
					let guard = this.readInput(values[0])
					let update = this.call(binding, 'update', [guard, ...rest])
					if (name === 'on') {
						this.whenChanged(start, [update])
					}
					else {
						this.updates.push(update)
					}
					return binding
				}
			}

			if (conditional) {
				// A guarded argument may dereference data that is absent when the binding is disabled.
				for (let argument of values.slice(1)) {
					TrackingAreaTree.specifyType(argument,
						TrackingAreaTypeMask.ConditionalContent | TrackingAreaTypeMask.TemplateExpression
					)
				}

				args = this.deferred(() => {
					let [guard, ...rest] = values.map(node => Interpolator.outputSelfUnique(node) as ts.Expression)
					return this.f.createConditionalExpression(
						guard, undefined, this.f.createArrayLiteralExpression(rest), undefined, this.f.createNull()
					)
				})
			}
			else if (values.length === 1) {
				args = this.f.createArrayLiteralExpression([this.value(index)])
				compare = this.scalar(index, true)
			}
			else {
				args = this.f.createArrayLiteralExpression(values.map(node => {
					return this.deferred(() => Interpolator.outputSelfUnique(node) as ts.Expression)
				}))
			}
		}

		let params = conditional
			? [
				this.f.createStrictInequality(args, this.f.createNull()),
				this.f.createSpreadElement(this.f.createBinaryExpression(
					args, ts.SyntaxKind.QuestionQuestionToken, this.f.createArrayLiteralExpression()
				)),
			]
			: [this.f.createTrue(), ...(args as ts.ArrayLiteralExpression).elements]

		let update = this.call(binding, 'update', params)
		if (start === this.reads.length) {
			this.init.push(update)
		}
		else if (compare) {
			this.whenChanged(start, [update])
		}
		else {
			this.updates.push(update)
		}
		return binding
	}

	/** Coalesce adjacent scalar fragments, separating dynamic node ranges with stable anchors. */
	private contentNode(node: HTMLNode, parent: ts.Identifier | null) {
		let content = trimText(node.text!)
		let {valueIndices} = TemplateSlotPlaceholder.parseTemplateContent(content)
		let start = 0
		for (let part of valueIndices ?? []) {
			if (this.scalar(part.index)) {
				continue
			}

			this.implicitText(parent, content.slice(start, part.start))
			let value = this.valueNodes[part.index]
			let kind = getPaintContentType(this, value)
			let slot = this.contentSlot(parent, kind)
			let type = this.helper.types.getMirroredType(value)
			let checker = this.helper.types.getMirroredTypeChecker(value)
			let members = type.isUnion() ? type.types : [type]
			let array = (item: ts.Type) => checker.isArrayType(item) || checker.isTupleType(item)
			let inputStart = this.reads.length
			let input: ts.Expression
			
			if (members.every(array)) {
				trackMembersOf(this.valueNodes[part.index])
				input = this.input(part.index)
			}
			else if (members.some(array) && ObservedChecker.getElementsObserved(value)) {
				
				// Observe the evaluated value only if the selected union member is an array.
				Modifier.addImport('$trackPaintList', 'lupos.paint')
				
				input = this.deferred(() => this.f.createCallExpression(
					this.f.createIdentifier('$trackPaintList'), undefined, [this.expression(part.index)]
				))
			}
			else {
				input = this.input(part.index)
			}

			let update = this.call(slot, 'update', [input])
			if (kind === 'Text' || kind === 'Node') {
				this.whenChanged(inputStart, [update])
			}
			else {
				this.updates.push(update)
			}
			start = part.end
		}

		this.implicitText(parent, content.slice(start))
	}

	/** Text in ordinary groups occupies one layout item per continuous run. */
	private implicitText(parent: ts.Identifier | null, content: string) {
		if (content) {
			let text = this.construct('Text')
			this.text(text, content)
			this.append(parent, text)
		}
	}

	/** Explicit Text bodies update the graphic's text property directly. */
	private text(target: ts.Identifier, content: string) {
		let parsed = TemplateSlotPlaceholder.parseTemplateContent(trimText(content), true)
		let strings = parsed.strings!.map(value => value.text)
		let indices = parsed.valueIndices?.map(value => value.index) ?? []
		let start = this.reads.length
		let value = this.concatenate(strings, indices, true)
		this.assign(target, 'text', value, this.reads.length > start, false, start)
	}

	/** Preserve string concatenation even when the first two substitutions are numbers. */
	private concatenate(strings: string[], indices: number[], text: boolean) {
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
	private scalar(index: number, property = false) {
		let type = this.helper.types.getMirroredType(this.valueNodes[index])
		let types = type.isUnion() ? type.types : [type]
		let mask = ts.TypeFlags.StringLike | ts.TypeFlags.NumberLike
		if (property) {
			mask |= ts.TypeFlags.BooleanLike | ts.TypeFlags.Null | ts.TypeFlags.Undefined
		}
		return types.every(item => (item.flags & mask) !== 0)
	}

	/** Keep side effects and observed reads in the render method. */
	private value(index: number, objects = false): ts.Expression {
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
	private input(index: number) {
		return this.readInput(this.valueNodes[index])
	}

	/** Emit the expression after nested template and dependency transformations. */
	private expression(index: number) {
		return Interpolator.outputSelfUnique(this.valueNodes[index]) as ts.Expression
	}

	/** Match the HTML compiler's purity and structural identity rules. */
	private readInput(node: ts.Expression) {
		let hash = canReuseValue(node) ? Hashing.hashNode(node).key : undefined
		return this.deferred(() => Interpolator.outputSelfUnique(node) as ts.Expression, hash)
	}

	/** Reserve an input now and produce its final syntax after visiting the literal. */
	private deferred(output: () => ts.Expression, hash?: HashKey) {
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
	private assign(
		target: ts.Identifier,
		name: string,
		value: ts.Expression,
		dynamic: boolean,
		component = false,
		start?: number
	) {
		let property = this.f.createPropertyAccessExpression(target, name)
		let assignment = this.f.createExpressionStatement(this.f.createAssignment(property, value))
		if (!dynamic) {
			this.init.push(assignment)
			return
		}

		let statements = [assignment]
		if (component) {
			Modifier.addImport('trackSet', 'lupos')
			statements.push(this.f.createExpressionStatement(this.f.createCallExpression(
				this.f.createIdentifier('trackSet'), undefined, [target, this.f.createStringLiteral(name)]
			)))
		}

		if (start !== undefined || component) {
			this.whenChanged(start ?? this.reads.length - 1, statements)
		}
		else {
			this.updates.push(...statements)
		}
	}

	/** Compare the expression range shared by a scalar property, listener or slot. */
	private whenChanged(start: number, statements: ts.Statement[]) {
		let indices = new Set(this.reads.slice(start))
		let index = this.reads[start]
		let last = this.updates.at(-1)
		if (indices.size === 1 && last && 'guard' in last && last.guard === index) {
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

		this.updates.push({guard: indices.size === 1 ? index : null, condition: changed, writes: statements})
	}

	/** Declare a detached node or binding inside the initializer. */
	private construct(name: string, args: ts.Expression[] = [], runtime = true) {
		if (runtime) {
			Modifier.addImport(name, 'lupos.paint')
		}

		let id = this.f.createIdentifier('$paint_' + this.nextId++)
		let value = this.f.createNewExpression(this.f.createIdentifier(name), undefined, args)
		this.init.push(this.declare(id, value, ts.NodeFlags.Let))
		return id
	}

	/** Attach static descendants before any root enters a live scene. */
	private append(parent: ts.Identifier | null, child: ts.Identifier) {
		if (parent) {
			this.init.push(this.call(parent, 'appendChild', [child]))
		}
		else {
			this.roots.push(child)
		}
	}

	/** Emit an ordinary node or binding method call. */
	private call(target: ts.Identifier, name: string, args: ts.Expression[]) {
		let method = this.f.createPropertyAccessExpression(target, name)
		return this.f.createExpressionStatement(this.f.createCallExpression(method, undefined, args))
	}

	/** Declare a variable at the maker or initializer scope. */
	private declare(id: ts.Identifier, value: ts.Expression, flags: ts.NodeFlags) {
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
			fields.push(f.createPropertyAssignment('parts', f.createArrayLiteralExpression(this.parts)))
		}

		if (this.updates.length) {
			let updates = this.updates.map(item => 'guard' in item
				? f.createIfStatement(item.condition, f.createBlock(item.writes, true))
				: item)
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
