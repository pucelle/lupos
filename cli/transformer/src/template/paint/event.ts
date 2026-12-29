import ts from 'typescript'
import {Modifier} from '../../core'
import {HTMLAttribute, TemplateSlotPlaceholder} from '../../lupos-ts-module'
import {emitEventModifiers, emitHandlerAssignment} from '../event-modifiers'
import type {PaintTemplateEmitter} from './emitter'


/** Register simple events like HTML component events. Filters use the Paint event map. */
export function emitEvent(ctx: PaintTemplateEmitter, target: ts.Identifier, attr: HTMLAttribute, afterOn: boolean) {
	if (!attr.value || attr.quoted || !TemplateSlotPlaceholder.isCompleteSlotIndex(attr.value)) {
		return
	}

	let index = TemplateSlotPlaceholder.getUniqueSlotIndex(attr.value)!
	let [event, ...modifiers] = attr.name.slice(1).split('.')
	let method = ctx.receiverMethod(ctx.valueNodes[index])
	let name = ctx.f.createStringLiteral(event)
	let context = ctx.f.createIdentifier('$context')
	let register: ts.Statement

	if (modifiers.length === 0 || method && modifiers.length === 1 && modifiers[0] === 'once') {
		if (method) {
			register = ctx.call(target, modifiers.length ? 'once' : 'on', [name, method, context])
		}
		else {
			Modifier.addImport('EventBinding', 'lupos')

			let binding = ctx.construct('EventBinding', [context], false)
			let handler = ctx.f.createPropertyAccessExpression(binding, 'handle')

			register = ctx.call(target, 'on', [name, handler, binding])
			emitHandler(ctx, binding, index)
		}
	}
	else {
		let options = emitEventModifiers(modifiers, 'paint')
		let binding = ctx.construct('PaintEventBinding', [target, name, context, ...options])
		if (method) {
			ctx.init.push(ctx.f.createExpressionStatement(emitHandlerAssignment(binding, method)))
		}
		else {
			emitHandler(ctx, binding, index)
		}

		register = ctx.call(binding, 'afterConnectCallback', [])
	}

	// A preceding :on chooses its event during update. Register later methods after it, once.
	if (afterOn) {
		let installed = ctx.f.createUniqueName('$installed')
		ctx.init.push(ctx.declare(installed, undefined, ts.NodeFlags.Let))
		
		let mark = ctx.f.createExpressionStatement(ctx.f.createAssignment(installed, ctx.f.createTrue()))
		ctx.updates.push(ctx.f.createIfStatement(ctx.f.createLogicalNot(installed), ctx.f.createBlock([register, mark], true)))
	}
	else {
		ctx.init.push(register)
	}
}


/** Keep a replaceable callback current without re-registering its listener. */
function emitHandler(ctx: PaintTemplateEmitter, binding: ts.Identifier, index: number) {
	let assignment = emitHandlerAssignment(binding, ctx.input(index))
	ctx.whenChanged(ctx.reads.length - 1, [ctx.f.createExpressionStatement(assignment)])
}
