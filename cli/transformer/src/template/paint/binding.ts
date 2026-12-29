import ts from 'typescript'
import {Interpolator, Modifier, Packer} from '../../core'
import {ObservedChecker, TrackingAreaTree, TrackingAreaTypeMask, TrackingPatch} from '../../lupos'
import {getPaintBindingArguments, getPaintRefAssignment, isPaintBinding, PAINT_INTERNAL_BINDINGS, HTMLAttribute, HTMLNode, TemplateSlotPlaceholder} from '../../lupos-ts-module'
import {createBindingRefCallback, foldLiteral, isStaticLiteral, fixedEntries} from '../expression'
import {getExplicitProperties, hasBindingReference, trackMembersOf} from '../props'
import {componentMember, isPlainInput} from '../component-input'
import type {PaintTemplateEmitter} from './emitter'
import type {PaintElementInfo} from './node'
import {emitEvent} from './event'


/** Represents a local binding reference or the target of a `:props` assignment. */
type BindingSource = ts.Identifier | {props: ts.Expression}


/** Compile the same input assignments for either constructor form. */
export function emitAttributes(ctx: PaintTemplateEmitter, node: HTMLNode, target: ts.Identifier, info: PaintElementInfo) {
	let previous: BindingSource | undefined
	let afterOn = false

	for (let attr of node.attrs ?? []) {
		if (attr.name.startsWith('@')) {
			emitEvent(ctx, target, attr, afterOn)
			continue
		}

		if (!isPaintBinding(attr.name)) {
			emitAttribute(ctx, target, attr, info)
			continue
		}

		if (attr.name === ':ref' || attr.name === ':ref.binding') {
			emitReference(ctx, target, attr, attr.name === ':ref.binding' ? previous : undefined)
		}
		else if (attr.name === ':props' || attr.name === '?:props') {
			previous = emitProps(ctx, node, target, attr, info)
		}
		else {

			// Declare the reference first
			// because a literal update can activate the binding immediately.
			let next = node.attrs?.find(item => item.start > attr.start && item.name !== ':ref' && isPaintBinding(item.name))
			previous = next?.name === ':ref.binding'
				? ctx.construct('PaintRefBinding', [ctx.f.createNull(), ctx.f.createIdentifier('$context')])
				: undefined

			emitBinding(ctx, target, attr, info.index === null && !previous, previous)
			afterOn ||= /^\??:on(?:\.|$)/.test(attr.name)
		}
	}
}


/** Emits input assignments for `:props`. A following `:ref.binding` manages its own connection. */
function emitProps(
	ctx: PaintTemplateEmitter,
	node: HTMLNode,
	target: ts.Identifier,
	attr: HTMLAttribute,
	info: PaintElementInfo
) {
	let index = attr.value && TemplateSlotPlaceholder.getUniqueSlotIndex(attr.value)
	if (typeof index !== 'number') {
		return
	}

	let excluded = getExplicitProperties(node)
	if (info.text && info.children.length) {
		excluded.push('text')
	}

	let referenced = hasBindingReference(node, attr)
	let conditional = attr.name === '?:props'
	if (!conditional && !referenced && emitFixedProps(ctx, target, index, excluded, info)) {
		return
	}

	let values = getPaintBindingArguments(ctx, ctx.valueNodes[index])
	let bag = values[values.length - 1]
	trackMembersOf(bag)

	let binding = ctx.construct('PaintPropsBinding', [
		target,
		ctx.f.createIdentifier('$context'),
		...ctx.bindingOptions(excluded),
	])

	let input = conditional && values.length === 2
		? guardedProps(ctx, values[0], bag)
		: ctx.input(index)
	ctx.updates.push(ctx.call(binding, 'update', [input]))

	if (!referenced) {
		return
	}

	let props = conditional
		? ctx.f.createConditionalExpression(input, undefined, binding, undefined, ctx.f.createNull())
		: binding

	return {props}
}


/** Creates an expression that evaluates props only while enabled and reuses constant literals. */
function guardedProps(ctx: PaintTemplateEmitter, guard: ts.Expression, bag: ts.Expression) {
	let f = ctx.f
	if (isStaticLiteral(bag, true) && fixedEntries(bag)) {
		let props = f.createUniqueName('$props')
		ctx.init.push(ctx.declare(props, bag, ts.NodeFlags.Const))
		return f.createConditionalExpression(ctx.readInput(guard), undefined, props, undefined, f.createNull())
	}

	TrackingAreaTree.specifyType(bag,
		TrackingAreaTypeMask.ConditionalContent | TrackingAreaTypeMask.TemplateExpression
	)

	return ctx.deferred(() => f.createConditionalExpression(
		Interpolator.outputSelfUnique(guard) as ts.Expression, undefined,
		Interpolator.outputSelfUnique(bag) as ts.Expression, undefined, f.createNull()
	))
}


/** Emits calls to the shared setter for known keys without creating a binding or a part. */
function emitFixedProps(
	ctx: PaintTemplateEmitter,
	target: ts.Identifier,
	index: number,
	excluded: string[],
	info: PaintElementInfo
): boolean {
	let inputs = fixedEntries(ctx.valueNodes[index], excluded)
	if (!inputs) {
		return false
	}

	if (!inputs.length) {
		return true
	}

	Modifier.addImport('PaintPropsBinding', 'lupos.paint')
	let binding = ctx.f.createIdentifier('PaintPropsBinding')

	let observed = info.index === null
		? info.component ? ctx.f.createTrue() : ctx.f.createFalse()
		: ctx.f.createCallExpression(ctx.f.createPropertyAccessExpression(target, 'isComponent'), undefined, [])

	// Preserve write order and compare against the actual target on each update.
	let output = inputs.every(item => isStaticLiteral(item.value)) ? ctx.init : ctx.updates

	for (let {name, value} of inputs) {
		let input = isStaticLiteral(value) ? foldLiteral(value)
			: ctx.readInput(value)

		output.push(ctx.call(binding, '$set', [target, ctx.f.createStringLiteral(name), input, observed]))
	}

	return true
}


/** Publish the attached node or the preceding lexical binding on connection. */
function emitReference(ctx: PaintTemplateEmitter, target: ts.Identifier, attr: HTMLAttribute, source?: BindingSource) {
	let index = attr.value && TemplateSlotPlaceholder.getUniqueSlotIndex(attr.value)
	if (typeof index !== 'number') {
		return
	}

	let binding = source && !('props' in source)
		? source
		: ctx.construct('PaintRefBinding', [target, ctx.f.createIdentifier('$context')])

	ctx.addPart(binding, target)

	if (source && 'props' in source) {
		ctx.updates.push(ctx.call(binding, 'setRefValue', [source.props]))
	}

	let destination = getPaintRefAssignment(ctx, ctx.valueNodes[index])

	if (!destination) {
		ctx.updates.push(ctx.call(binding, 'update', [ctx.input(index)]))
		return
	}

	let access = ctx.helper.access.isAccess(destination)
	if (access && ObservedChecker.getSelfObserved(destination)) {
		TrackingPatch.ignore(destination)
		TrackingPatch.addCustomTracking(destination, 'set')
	}

	let parameter = ctx.f.createUniqueName('$ref')

	let setter = ctx.f.createFunctionExpression(
		undefined, undefined, undefined, undefined,
		[ctx.f.createParameterDeclaration(undefined, undefined, parameter)],
		undefined,
		ctx.f.createBlock([
			ctx.f.createExpressionStatement(ctx.f.createAssignment(destination, parameter)),
			...Packer.toStatements(TrackingPatch.outputIsolatedTracking(destination, 'set')),
		], true)
	)

	// Only a direct receiver property is independent of local render scope.
	if (ts.isPropertyAccessExpression(destination) && destination.expression.kind === ts.SyntaxKind.ThisKeyword) {
		ctx.init.push(ctx.call(binding, 'update', [setter]))
	}
	else {
		ctx.updates.push(ctx.call(binding, 'update', [ctx.deferred(() => setter)]))
	}
}


/** Bind a typed property to the node itself. */
function emitAttribute(ctx: PaintTemplateEmitter, target: ts.Identifier, attr: HTMLAttribute, info: PaintElementInfo) {
	let name = attr.name.slice(1)

	if (attr.name.startsWith('.') && /^[$A-Z_a-z][$\w]*$/.test(name)) {
		let parsed = TemplateSlotPlaceholder.parseTemplateContent(attr.value ?? '', attr.quoted)
		let indices = parsed.valueIndices?.map(value => value.index) ?? []
		let strings = parsed.strings?.map(value => value.text)
		let start = ctx.reads.length
		let value: ts.Expression

		if (attr.value === null) {
			value = ctx.f.createTrue()
		}
		else if (!strings) {
			value = ctx.value(indices[0], name === 'layout')

			// Snapshotting setters need an assignment even when the input object is mutated in place.
			if (name === 'layout') {
				trackMembersOf(ctx.valueNodes[indices[0]])
			}
		}
		else {
			value = ctx.concatenate(strings, indices, false)
		}

		let dynamic = ctx.reads.length > start
		let primitive = !!strings || indices.length === 1 && ctx.scalar(indices[0], true)

		// Accessors perform their own invalidation. Plain observed inputs need a write notification.
		let members = info.component ? info.declarations.map(item => componentMember(item, name)) : []
		let field = members.some(member => member && ts.isPropertyDeclaration(member))
		let merge = info.index === null && members.length === 1 && isPlainInput(members[0])

		ctx.assign(target, name, value, dynamic, field, primitive ? start : undefined, merge)
	}
}


/** Bind a lexical constructor and evaluate guarded arguments only while active. */
function emitBinding(
	ctx: PaintTemplateEmitter, target: ts.Identifier, attr: HTMLAttribute, allowDirect: boolean, ref?: ts.Identifier
) {
	let conditional = attr.name.startsWith('?')
	let [name, ...modifiers] = attr.name.slice(conditional ? 2 : 1).split('.')
	let internal = PAINT_INTERNAL_BINDINGS[name]

	let reference = internal ? undefined : ctx.retainReference(name)
	let direct = !conditional && allowDirect && reference && isUpdateOnly(ctx, reference)
	let parameters: ts.Expression[] = [target, ctx.f.createIdentifier('$context')]
	parameters.push(...ctx.bindingOptions(modifiers))

	let receiver: ts.Expression

	if (direct) {
		receiver = directBinding(ctx, name, parameters)
	}
	else {
		if (internal) {
			Modifier.addImport(internal.name, 'lupos.paint')
		}

		parameters.unshift(ctx.f.createIdentifier(internal?.name ?? name))

		if (ref) {
			if (!modifiers.length) {
				parameters.push(ctx.f.createIdentifier('undefined'))
			}
			parameters.push(createBindingRefCallback(ref))
		}

		receiver = ctx.construct('PaintPartDelegator', parameters)

		if (internal?.name === 'PaintOnBinding') {
			ctx.init.push(ctx.call(receiver, 'afterConnectCallback', [ctx.f.createNumericLiteral(0)]))
		}
		else {
			ctx.addPart(receiver, target)
		}
	}

	let parsed = TemplateSlotPlaceholder.parseTemplateContent(attr.value ?? '', attr.quoted)
	let index = parsed.valueIndices?.[0]?.index
	let start = ctx.reads.length
	let args: ts.Expression
	let compare = false

	if (attr.value === null || parsed.strings || index === undefined) {
		let value = attr.value === null ? ctx.f.createTrue() : ctx.concatenate(
			parsed.strings?.map(item => item.text) ?? [''],
			parsed.valueIndices?.map(item => item.index) ?? [],
			false
		)

		args = ctx.f.createArrayLiteralExpression([value])
		compare = true
	}
	else {
		let values = getPaintBindingArguments(ctx, ctx.valueNodes[index])

		// Never evaluate guarded render expressions until the condition is true.
		if (conditional && values.length) {
			let rest = values.slice(1).map(node => ctx.stableArgument(node))
			if (rest.every(item => item !== null)) {
				let guard = ctx.readInput(values[0])
				let update = ctx.call(receiver, 'update', [guard, ...rest])
				if (name === 'on') {
					ctx.whenChanged(start, [update])
				}
				else {
					ctx.updates.push(update)
				}
				return
			}
		}

		if (conditional) {
			// A guarded argument may dereference data that is absent when the binding is disabled.
			for (let argument of values.slice(1)) {
				TrackingAreaTree.specifyType(argument,
					TrackingAreaTypeMask.ConditionalContent | TrackingAreaTypeMask.TemplateExpression
				)
			}

			args = ctx.deferred(() => {
				let [guard, ...rest] = values.map(node => Interpolator.outputSelfUnique(node) as ts.Expression)
				return ctx.f.createConditionalExpression(
					guard, undefined, ctx.f.createArrayLiteralExpression(rest), undefined, ctx.f.createNull()
				)
			})
		}
		else if (values.length === 1) {
			args = ctx.f.createArrayLiteralExpression([ctx.value(index)])
			compare = ctx.scalar(index, true)
		}
		else {
			args = ctx.f.createArrayLiteralExpression(values.map(node => {
				return ctx.deferred(() => Interpolator.outputSelfUnique(node) as ts.Expression)
			}))
		}
	}

	let params = conditional
		? [
			ctx.f.createStrictInequality(args, ctx.f.createNull()),
			ctx.f.createSpreadElement(ctx.f.createBinaryExpression(
				args, ts.SyntaxKind.QuestionQuestionToken, ctx.f.createArrayLiteralExpression()
			)),
		]
		: [...(args as ts.ArrayLiteralExpression).elements]

	if (!conditional && !direct) {
		params.unshift(ctx.f.createTrue())
	}

	let update = ctx.call(receiver, 'update', params)

	if (start === ctx.reads.length) {
		ctx.init.push(update)
	}
	else if (compare) {
		ctx.whenChanged(start, [update])
	}
	else {
		ctx.updates.push(update)
	}
}


/** Only a known update-only class can skip registration and permanent cleanup. */
function isUpdateOnly(ctx: PaintTemplateEmitter, reference: ts.Node) {
	let declaration = ctx.helper.symbol.resolveDeclaration(reference, ts.isClassDeclaration)
	if (!declaration || ts.getDecorators(declaration)?.length) {
		return false
	}

	let type = ctx.helper.types.typeOf(declaration)
	let update = type.getProperty('update')

	return !!update && !(update.flags & ts.SymbolFlags.Optional)
		&& !type.getProperty('afterConnectCallback')
		&& !type.getProperty('beforeDisconnectCallback')
		&& !type.getProperty('dispose')
}


/** Construct at the first update so earlier property writes are visible to the constructor. */
function directBinding(ctx: PaintTemplateEmitter, name: string, parameters: ts.Expression[]) {
	let binding = ctx.f.createUniqueName('$binding')
	ctx.init.push(ctx.declare(binding, undefined, ts.NodeFlags.Let))

	let create = ctx.f.createNewExpression(ctx.f.createIdentifier(name), undefined, parameters)
	return ctx.f.createBinaryExpression(binding, ts.SyntaxKind.QuestionQuestionEqualsToken, create)
}
