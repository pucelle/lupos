import ts from 'typescript'
import {Interpolator, Modifier, Packer, transformContext, VisitTree} from '../../core'
import {CapturedHashing} from './captured-hashing'
import {TrackingReferences} from './references'
import type {CapturedItem} from './capturer'


/** Output-ready receiver and key, without constructing an access expression. */
interface TrackingExpression {

	/** Output receiver after reference replacement and normalization. */
	exp: ts.Expression

	/** Output dependency key. */
	key: ts.Expression

	/** Whether the receiver guards this dependency directly. */
	optional: boolean

	/** Whether the output position already guarantees a present receiver. */
	guarded: boolean
}


/** Emit a grouped call after receiver normalization and optional-chain handling. */
type TrackingCall = (type: 'get' | 'set', receiver: ts.Expression, keys: ts.Expression[]) => ts.Expression

/** One receiver with unique keys in their original order. */
interface TrackingGroup {
	first: TrackingExpression
	keys: Map<string | number, ts.Expression>
}


export namespace AccessGrouper {

	/** Group captured receivers and keys into tracking calls. */
	export function makeExpressions(
		items: CapturedItem[],
		type: 'get' | 'set',
		atNode?: ts.Node,
		call: TrackingCall = createCall
	): ts.Expression[] {
		if (!items.length) {
			return []
		}

		if (items.length === 1) {
			let entry = makeTrackingExpression(items[0], type, atNode)
			return [createGroupedExpression(entry, [entry.key], type, call)]
		}

		let groups = new Map<number | string, TrackingGroup>()

		for (let item of items) {
			let entry = makeTrackingExpression(item, type, atNode)
			let hash = CapturedHashing.hash(item)
			let flags = Number(entry.optional) * 2 + Number(entry.guarded)

			// Replaced references can have different temporaries for identical source expressions.
			let receiver = item.referencedAtInternal && TrackingReferences.hasInternalReferenced(item.exp)
				? flags + ':' + transformContext.helper.getFullText(entry.exp).trim()
				: hash.expHashKey * 4 + flags

			let group = groups.get(receiver)
			if (!group) {
				group = {first: entry, keys: new Map()}
				groups.set(receiver, group)
			}

			if (group.keys.has('')) {
				continue
			}

			let key = ts.isStringLiteral(entry.key) && entry.key.text === '' ? ''
				: typeof item.key === 'object' && item.referencedAtInternal && TrackingReferences.hasInternalReferenced(item.key)
					? transformContext.helper.getFullText(entry.key)
				: hash.keyHashKey!

			if (key === '') {
				group.keys.clear()
			}
			if (!group.keys.has(key)) {
				group.keys.set(key, entry.key)
			}
		}

		return Array.from(groups.values(), group => createGroupedExpression(group.first, [...group.keys.values()], type, call))
	}

	/** Output references and normalize the receiver and key independently. */
	function makeTrackingExpression(item: CapturedItem, type: 'get' | 'set', atNode?: ts.Node): TrackingExpression {
		let exp = Interpolator.outputReplaceableChildren(item.exp) as ts.Expression
		let key: ts.Expression

		if (typeof item.key === 'string') {
			key = transformContext.factory.createStringLiteral(item.key)
		}
		else if (typeof item.key === 'number') {
			key = Packer.createNumeric(item.key)
		}
		else {
			key = Interpolator.outputReplaceableChildren(item.key) as ts.Expression
		}

		return {
			exp: Packer.normalize(simplify(exp), true) as ts.Expression,
			key: Packer.normalize(simplify(key), true) as ts.Expression,
			optional: item.optional && (type === 'set' || typeof item.key === 'object'),
			guarded: isReceiverGuardedAt(item.node, atNode),
		}
	}

	/** 
	 * Check whether can be guarded at `atNode`,
	 * a?.b(...), `...` range is guarded by `a`.
	 */
	function isReceiverGuardedAt(node: ts.Expression, atNode?: ts.Node): boolean {
		if (!atNode) {
			return false
		}

		// `a?.b[...]`.
		if (ts.isElementAccessChain(node)) {
			return VisitTree.isContains(node.argumentExpression, atNode)
		}

		// `a?.b(...)`.
		else if (ts.isCallChain(node)) {
			return node.arguments.some(arg => VisitTree.isContains(arg, atNode))
		}

		return false
	}

	/**
	 * Remove parts already evaluated at the original reference position.
	 * `(a, b, c)` -> `c`, `($ref = b)` -> `$ref`.
	 */
	function simplify(node: ts.Node): ts.Node {
		if (ts.isParenthesizedExpression(node)) {
			let exp = node.expression

			if (ts.isBinaryExpression(exp)
				&& exp.operatorToken.kind === ts.SyntaxKind.CommaToken
			) {
				return simplify(exp.right)
			}
		}

		if (ts.isBinaryExpression(node)
			&& node.operatorToken.kind === ts.SyntaxKind.EqualsToken
		) {
			return simplify(node.left)
		}

		return ts.visitEachChild(node, simplify as ts.Visitor, transformContext.transformationContext)
	}

	/** Create a tracking call and preserve its optional-chain guard. */
	function createGroupedExpression(
		item: TrackingExpression,
		keys: ts.Expression[],
		type: 'get' | 'set',
		call: TrackingCall
	): ts.Expression {
		let optionalExp: ts.Expression | null = !item.guarded && item.optional ? item.exp : null

		let needsGuard = type === 'set' || keys.some(key => !ts.isLiteralExpression(key))
		if (needsGuard && !item.guarded && !optionalExp && transformContext.helper.access.isAccess(item.exp)) {
			optionalExp = transformContext.helper.access.getOptionalChainingExp(item.exp)
		}

		let exp = item.guarded || optionalExp ? removeGuardedOptionalChain(item.exp) : item.exp
		let tracking = call(type, Packer.removeAccessComments(exp), keys.map(key => Packer.removeAccessComments(key)))

		if (optionalExp) {
			return transformContext.factory.createBinaryExpression(
				Packer.removeAccessComments(optionalExp),
				transformContext.factory.createToken(ts.SyntaxKind.AmpersandAmpersandToken),
				tracking
			)
		}
		else {
			return tracking
		}
	}

	/** Select the fixed-arity helper only after the final keys are known. */
	export function createCall(type: 'get' | 'set', receiver: ts.Expression, keys: ts.Expression[]) {
		let name = type === 'get' ? 'trackGet' : 'trackSet'
		if (keys.length === 1) {
			name += 'One'
		}

		Modifier.addImport(name, 'lupos')
		let f = transformContext.factory

		return f.createCallExpression(f.createIdentifier(name), undefined, [receiver, ...keys])
	}

	/** Remove receiver-chain guards already satisfied outside the call, leaving computed keys untouched. */
	function removeGuardedOptionalChain(exp: ts.Expression): ts.Expression {
		exp = Packer.normalize(exp, false) as ts.Expression

		if (ts.isPropertyAccessExpression(exp)) {
			return transformContext.factory.createPropertyAccessExpression(
				removeGuardedOptionalChain(exp.expression),
				exp.name
			)
		}
		else if (ts.isElementAccessExpression(exp)) {
			return transformContext.factory.createElementAccessExpression(
				removeGuardedOptionalChain(exp.expression),
				exp.argumentExpression
			)
		}
		else {
			return exp
		}
	}

}
