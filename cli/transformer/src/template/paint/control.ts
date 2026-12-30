import ts from 'typescript'
import {Packer} from '../../core'
import {getControlValueIndex, HTMLNode, parseForHeader, parseForKey, parseForRenderer, TemplateSlotPlaceholder} from '../../lupos-ts-module'
import {hasAwaitInputs, trackBranches, trackLoop} from '../control-tracking'
import type {PaintTemplateEmitter} from './emitter'


/** The selector is evaluated once and each successive case stays lazy. */
export function emitConditional(
	ctx: PaintTemplateEmitter,
	branches: HTMLNode[],
	parent: ts.Identifier | null,
	control = branches[0],
	selector?: number
) {
	let conditions = branches.map(getControlValueIndex)
	let cache = control.attrs?.some(attr => attr.name === 'cache')

	trackBranches(ctx.node, ctx.valueNodes, conditions, branches.map(branch => branch.getContentString()))

	let bodies = branches.map(branch => branch.children.length ? ctx.fragment(branch) : null)

	let value = ctx.deferred(() => {
		let subject = selector === undefined ? null : ctx.f.createUniqueName('$switch')
		let checks = conditions.map(index => {
			if (index === null) {
				return ctx.f.createNull()
			}

			let test = ctx.expression(index)
			return subject ? ctx.f.createStrictEquality(subject, test) : test
		})

		let results = bodies.map(body => body?.output() ?? ctx.f.createNull())
		if (conditions.at(-1) !== null) {
			results.push(ctx.f.createNull())
		}

		let result = Packer.toConditionalExpression(checks, results)
		if (!subject) {
			return result
		}

		let parameter = ctx.f.createParameterDeclaration(undefined, undefined, subject)
		let select = ctx.f.createArrowFunction(undefined, undefined, [parameter], undefined, undefined, result)
		return ctx.f.createCallExpression(select, undefined, [ctx.expression(selector!)])
	})

	let slot = ctx.contentSlot(parent, cache ? null : 'TemplateResult')
	if (cache) {
		updateBlock(ctx, selector === undefined ? 'CacheableIfBlock' : 'CacheableSwitchBlock', slot, [value])
	}
	else {
		ctx.updates.push(ctx.call(slot, 'update', [value]))
	}
}


/** Give the keyed body an independent maker even for a single child. */
export function emitKeyed(ctx: PaintTemplateEmitter, node: HTMLNode, parent: ts.Identifier | null) {
	let index = getControlValueIndex(node)
	if (index === null) {
		return
	}

	let slot = ctx.contentSlot(parent)
	let body = ctx.fragment(node)
	let args: ts.Expression[] = [ctx.input(index), ctx.deferred(() => body.output())]

	let cache = node.attrs?.some(attr => attr.name === 'cache')
	updateBlock(ctx, cache ? 'CacheableKeyedBlock' : 'KeyedBlock', slot, args)
}


/** The shared block owns its retained branches. Placement belongs to the paint slot. */
export function updateBlock(ctx: PaintTemplateEmitter, name: string, slot: ts.Identifier, args: ts.Expression[]) {
	let block = ctx.construct('Paint' + name, [slot])
	ctx.addPart(block)
	ctx.updates.push(ctx.call(block, 'update', args))
}


/** Emits a loop that schedules its own updates and uses a marker to position its rows. */
export function emitLoop(ctx: PaintTemplateEmitter, node: HTMLNode, parent: ts.Identifier | null) {
	let header = parseForHeader(node, ctx.valueNodes, ctx.helper)
	let renderer = parseForRenderer(node)
	let key = parseForKey(node)

	let source = header?.iterableIndex ?? renderer?.iterableIndex
	if (source === undefined) {
		return
	}

	trackLoop(ctx.node, ctx.valueNodes, header, renderer, key?.valueIndex ?? null, node.getContentString(), false)

	let block = ctx.construct('PaintForBlock', [ctx.f.createIdentifier('$context')])
	let data = ctx.input(source)

	if (key) {
		let selector = key.valueIndex === null
			? ctx.f.createStringLiteral(key.property ?? '')
			: ctx.stableArgument(ctx.valueNodes[key.valueIndex])

		let output = selector ? ctx.init : ctx.updates

		output.push(ctx.call(block, 'updateKey', [selector ?? ctx.input(key.valueIndex!)]))
	}

	if (header) {
		let body = ctx.fragment(node)
		let names = [header.bindingName]

		if (header.indexName) {
			names.push(header.indexName)
		}

		let params = names.map(name => ctx.f.createParameterDeclaration(undefined, undefined, name))
		let locals = new Set(header.names.map(name => name.text))
		let indices = TemplateSlotPlaceholder.getSlotIndices(node.getContentString()) ?? []

		if (body.scope.isTopmost() && ts.isIdentifier(header.bindingName)
			&& indices.every(index => usesOnlyRow(ctx.valueNodes[index], locals))) {

			// The shared loop calls the renderer with the original template receiver.
			ctx.lateInit.push(() => {
				let render = ctx.f.createFunctionExpression(undefined, undefined, undefined, undefined,
					params, undefined, ctx.f.createBlock([ctx.f.createReturnStatement(body.output())], true))
				return ctx.call(block, 'updateRenderFn', [render])
			})
		}
		else {
			let render = ctx.deferred(() =>
				ctx.f.createArrowFunction(undefined, undefined, params, undefined, undefined, body.output()))
			ctx.updates.push(ctx.call(block, 'updateRenderFn', [render]))
		}
	}
	else {
		let index = renderer!.rendererIndex
		let method = ctx.receiverMethod(ctx.valueNodes[index])
		let output = method ? ctx.init : ctx.updates

		output.push(ctx.call(block, 'updateRenderFn', [method ?? ctx.input(index)]))
	}

	let marker = ctx.f.createPropertyAccessExpression(block, 'marker')
	ctx.addPart(block, marker)
	ctx.append(parent, marker)
	ctx.updates.push(ctx.call(block, 'updateData', [data]))
}


/** Enclosing loop names and render locals must remain in the original closure. */
function usesOnlyRow(node: ts.Node, locals: Set<string>): boolean {
	if (ts.isIdentifier(node)) {
		return locals.has(node.text)
			|| ts.isPropertyAccessExpression(node.parent) && node.parent.name === node
	}

	if (ts.isPrivateIdentifier(node) || node.kind === ts.SyntaxKind.SuperKeyword || ts.isFunctionLike(node)
		|| ts.isTaggedTemplateExpression(node) || ts.isAwaitExpression(node)
	) {
		return false
	}

	return !ts.forEachChild(node, child => !usesOnlyRow(child, locals))
}


/** A pending fragment shares the same movable range as the resolved value. */
export function emitAwaitContent(ctx: PaintTemplateEmitter, node: HTMLNode, parent: ts.Identifier | null) {
	let index = getControlValueIndex(node)
	if (index === null) {
		return
	}

	let slot = ctx.contentSlot(parent)
	let dynamic = hasAwaitInputs(node)
	let pending = node.children.length ? ctx.fragment(node) : null

	if (dynamic && pending) {
		let promise = ctx.input(index)
		let value = ctx.deferred(() => pending.output())
		ctx.updates.push(ctx.call(slot, 'updateAwait', [promise, value]))
	}
	else {
		let value = pending ? ctx.deferred(() => pending.output()) : null
		let start = ctx.reads.length
		let promise = ctx.input(index)
		ctx.whenChanged(start, [ctx.call(slot, 'updateAwait', value ? [promise, value] : [promise])])
	}
}
