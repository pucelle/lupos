import ts from 'typescript'
import {Modifier} from '../../core'
import {ObservedChecker} from '../../lupos'
import {getPaintContentType, rendersPaintContent, getPaintElementInfo, HTMLNode, TemplateSlotPlaceholder, trimText} from '../../lupos-ts-module'
import {trackMembersOf} from '../props'
import type {PaintTemplateEmitter} from './emitter'
import {emitProjection} from './projection'
import {emitAttributes} from './binding'


/** Shared classification for constructors and their inputs. */
export type PaintElementInfo = ReturnType<typeof getPaintElementInfo>


/** Resolve lexical constructors, retaining imports used exclusively as tags. */
export function emitElement(ctx: PaintTemplateEmitter, node: HTMLNode, parent: ts.Identifier | null) {
	let name = node.tagName!

	let info = getPaintElementInfo(ctx, node)
	if (info.index !== null) {
		emitDynamicElement(ctx, node, parent, info)
		return
	}

	if (!/^[A-Z][$\w]*$/.test(name)) {
		return
	}

	ctx.retainReference(name)
	let target = ctx.construct(name, [], false)
	emitAttributes(ctx, node, target, info)

	if (info.component) {
		ctx.addComponent(target)
	}

	let children = info.children
	if (info.text && children.length) {
		emitText(ctx, target, children.map(child => child.text).join(''))
	}
	else if (children.length && info.component && rendersPaintContent(ctx, info.declarations[0])) {
		let projection = ctx.construct('PaintProjection', [target])
		ctx.addPart(projection, target)
		ctx.updates.push(ctx.call(projection, 'update', [emitProjection(ctx, node)]))
	}
	else {
		ctx.children(node, target)
	}

	ctx.append(parent, target)
	
	if (!parent) {
		ctx.finishRoot(target)
	}
}


/** Bind a runtime constructor to the same compiled setters and events as a static tag. */
function emitDynamicElement(ctx: PaintTemplateEmitter, node: HTMLNode, parent: ts.Identifier | null, info: PaintElementInfo) {
	let slot = ctx.contentSlot(parent)
	let block = ctx.construct('PaintDynamicComponentBlock', [slot])
	let binder = ctx.nested()
	let target = ctx.f.createIdentifier('$node')

	emitAttributes(binder, node, target, info)
	binder.finishRoot(target, true)

	let args = [ctx.input(info.index!), ctx.deferred(() => binder.output(true))]

	if (info.text && info.children.length) {
		emitText(binder, target, info.children.map(child => child.text).join(''))
	}
	else if (info.children.length) {
		args.push(emitProjection(ctx, node))
	}

	ctx.addPart(block, slot)
	ctx.updates.push(ctx.call(block, 'update', args))
}


/** Coalesce adjacent scalar fragments, separating dynamic node ranges with stable anchors. */
export function emitContentNode(ctx: PaintTemplateEmitter, node: HTMLNode, parent: ts.Identifier | null) {
	let content = trimText(node.text!)
	let {valueIndices} = TemplateSlotPlaceholder.parseTemplateContent(content)
	let start = 0

	for (let part of valueIndices ?? []) {
		if (ctx.scalar(part.index)) {
			continue
		}

		emitImplicitText(ctx, parent, content.slice(start, part.start))

		let value = ctx.valueNodes[part.index]
		let kind = getPaintContentType(ctx, value)
		let slot = ctx.contentSlot(parent, kind)
		let type = ctx.helper.types.getMirroredType(value)
		let checker = ctx.helper.types.getMirroredTypeChecker(value)
		let members = type.isUnion() ? type.types : [type]
		let array = (item: ts.Type) => checker.isArrayType(item) || checker.isTupleType(item)
		let inputStart = ctx.reads.length
		let input: ts.Expression

		if (members.every(array)) {
			trackMembersOf(ctx.valueNodes[part.index])
			input = ctx.input(part.index)
		}
		else if (members.some(array) && ObservedChecker.getElementsObserved(value)) {

			// Observe the evaluated value only if the selected union member is an array.
			Modifier.addImport('$trackPaintList', 'lupos.paint')

			input = ctx.deferred(() => ctx.f.createCallExpression(
				ctx.f.createIdentifier('$trackPaintList'), undefined, [ctx.expression(part.index)]
			))
		}
		else {
			input = ctx.input(part.index)
		}

		let update = ctx.call(slot, 'update', [input])
		if (kind === 'Text' || kind === 'Node') {
			ctx.whenChanged(inputStart, [update])
		}
		else {
			ctx.updates.push(update)
		}

		start = part.end
	}

	emitImplicitText(ctx, parent, content.slice(start))
}


/** Text in ordinary groups occupies one layout item per continuous run. */
function emitImplicitText(ctx: PaintTemplateEmitter, parent: ts.Identifier | null, content: string) {
	if (content) {
		let text = ctx.construct('Text')
		emitText(ctx, text, content)
		ctx.append(parent, text)
	}
}


/** Explicit Text bodies update the graphic's text property directly. */
function emitText(ctx: PaintTemplateEmitter, target: ts.Identifier, content: string) {
	let parsed = TemplateSlotPlaceholder.parseTemplateContent(trimText(content), true)
	let strings = parsed.strings!.map(value => value.text)
	let indices = parsed.valueIndices?.map(value => value.index) ?? []
	let start = ctx.reads.length
	let value = ctx.concatenate(strings, indices, true)
	
	ctx.assign(target, 'text', value, ctx.reads.length > start, false, start)
}
