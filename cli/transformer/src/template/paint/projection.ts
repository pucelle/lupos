import ts from 'typescript'
import {getPaintSlotName, HTMLNode, HTMLNodeType} from '../../lupos-ts-module'
import {trackBranches} from '../control-tracking'
import type {PaintTemplateEmitter} from './emitter'


/** Keep contiguous runs in source order, even when one name occurs several times. */
export function emitProjection(ctx: PaintTemplateEmitter, node: HTMLNode) {
	if (!node.children.some(child => getPaintSlotName(child))) {
		let body = ctx.fragment(node)
		return ctx.deferred(() => body.output())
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
		let body = ctx.nested()
		body.children(node, null, children)
		
		return {name, body}
	})

	return ctx.deferred(() => ctx.f.createArrayLiteralExpression(runs.map(({name, body}) => {
		return ctx.f.createArrayLiteralExpression([ctx.f.createStringLiteral(name), body.output()])
	})))
}


/** Fallback inputs are evaluated only for a missing name. */
export function emitOutlet(ctx: PaintTemplateEmitter, node: HTMLNode, parent: ts.Identifier | null) {
	let slot = ctx.contentSlot(parent)
	let name = ctx.f.createStringLiteral(getPaintSlotName(node, true))
	let fallback: ts.Expression = ctx.f.createNull()

	if (node.children.length) {
		trackBranches(ctx.node, ctx.valueNodes, [null], [node.getContentString()])
		let body = ctx.fragment(node)

		let optional = ctx.f.createToken(ts.SyntaxKind.QuestionDotToken)
		let projection = ctx.f.createPropertyAccessChain(ctx.f.createThis(), optional, '$projection')
		let has = ctx.f.createPropertyAccessChain(projection, optional, 'has')

		fallback = ctx.deferred(() => ctx.f.createConditionalExpression(
			ctx.f.createCallChain(has, undefined, undefined, [name]),
			undefined, ctx.f.createNull(), undefined, body.output()
		))
	}

	ctx.updates.push(ctx.call(slot, 'project', [ctx.f.createIdentifier('$context'), fallback, name]))
}
