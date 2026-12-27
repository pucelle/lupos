import ts from 'typescript'
import {HTMLAttribute, TemplateSlotPlaceholder} from '../../lupos-ts-module'
import {emitEventModifiers} from '../event-modifiers'
import type {PaintTemplateEmitter} from './emitter'


/** Group declared methods and preserve registration order around dynamic listeners. */
export function emitEvent(ctx: PaintTemplateEmitter, target: ts.Identifier, attr: HTMLAttribute, entries: ts.Expression[]) {
	if (!attr.value || attr.quoted || !TemplateSlotPlaceholder.isCompleteSlotIndex(attr.value)) {
		return
	}

	let index = TemplateSlotPlaceholder.getUniqueSlotIndex(attr.value)!
	let [event, ...modifiers] = attr.name.slice(1).split('.')
	let method = ctx.receiverMethod(ctx.valueNodes[index])
	let name = ctx.f.createStringLiteral(event)
	let options = emitEventModifiers(modifiers, 'paint')

	if (method) {
		entries.push(name, method, ...options)
	}
	else {
		flushEvents(ctx, target, entries)
		
		let binding = ctx.construct('PaintEventBinding', [
			target, name, ctx.f.createIdentifier('$context'), ...options,
		])

		ctx.parts.push(binding)
		ctx.assign(binding, 'handler', ctx.input(index), true, false, ctx.reads.length - 1)
	}
}


/** Flush before bindings that can register listeners and at the end of the element. */
export function flushEvents(ctx: PaintTemplateEmitter, target: ts.Identifier, entries: ts.Expression[]) {
	if (entries.length) {
		let group = ctx.construct('PaintEvents', [
			target, ctx.f.createIdentifier('$context'), ctx.f.createArrayLiteralExpression(entries.splice(0)),
		])

		ctx.parts.push(group)
	}
}
