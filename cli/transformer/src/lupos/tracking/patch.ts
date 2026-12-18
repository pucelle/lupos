import ts from 'typescript'
import {getTrackingTraversal} from './traversal'
import {ObservedChecker} from './observed-checker'
import {AccessGrouper} from './access-grouper'
import {ObservedStateMask} from '../decorators/types'
import {CapturedItem} from './capturer'
import {ListMap} from '../../lupos-ts-module'
import {defineSessionState, transformContext} from '../../core'


/** 
 * Ignores or adds some tracking additional or build a single tracking node
 * out of normal tracking process,
 */
export namespace TrackingPatch {

	/** State shared by TrackingPatch operations within one source file. */
	const getState = defineSessionState('TrackingPatch', () => ({
		ignored: new Set<ts.Node>(),
		forceTrackedTypeMask: new Map<ts.Node, number>(),
		forceInstantlyRun: new Set<ts.Node>(),
		customByClass: new ListMap<ts.ClassLikeDeclaration, CapturedItem>(),
	}))


	/** 
	 * Ignore outputting tracking node.
	 * Note it ignores outputting, not prevent observe checking.
	 */
	export function ignore(rawNode: ts.Node) {
		getState().ignored.add(rawNode)
	}

	/** Check whether have ignored outputting. */
	export function hasIgnored(rawNode: ts.Node): boolean {
		return getState().ignored.has(rawNode)
	}


	/** 
	 * Force re-check node.
	 * `node` can either be an expression or declaration
	 */
	export function forceTrackType(rawNode: ts.Expression | ts.Declaration, type: ObservedStateMask) {
		let currentType = getState().forceTrackedTypeMask.get(rawNode) ?? 0
		let nextType = currentType | type

		if (nextType !== currentType) {
			getState().forceTrackedTypeMask.set(rawNode, nextType)
		}
	}

	/** 
	 * Check whether force tracking node with tracking type.
	 * 
	 * `visitElements` specifies whether are visiting parent node of original
	 * to determine whether elements should be observed.
	 */
	export function isForceTrackedAs(rawNode: ts.Node, type: ObservedStateMask): boolean {
		return ((getState().forceTrackedTypeMask.get(rawNode) ?? 0) & type) > 0
	}


	/** Add custom tracking items. */
	export function addCustomTracking(
		rawNode: ts.Expression,
		type: 'get' | 'set',
		exp?: ts.Expression,
		key?: string | number | ts.Expression
	) {
		let optional = false

		if (exp === undefined || key === undefined) {
			if (!transformContext.helper.access.isAccess(rawNode)) {
				return
			}

			let parts = transformContext.helper.access.getAccessParts(rawNode)
			exp = parts.exp
			key = parts.key
			optional = parts.optional
		}

		let item: CapturedItem = {
			node: rawNode,
			type,
			exp,
			key,
			optional,
			referencedAtInternal: false,
		}

		let state = getState()
		let traversal = getTrackingTraversal()
		
		traversal.customCaptured ??= new ListMap()
		traversal.customCaptured.add(rawNode, item)

		// Nested classes can access private fields of an enclosing class.
		for (let parent: ts.Node | undefined = rawNode.parent; parent; parent = parent.parent) {
			if (ts.isClassLike(parent)) {
				state.customByClass.add(parent, item)
			}
		}
	}

	/** Get custom tracking items by node. */
	export function getCustomTrackingItemsByNode(rawNode: ts.Node, items = getTrackingTraversal().customCaptured) {
		return items?.get(rawNode)
	}

	/** Include ignored placeholders such as the write represented by a template ref. */
	export function getClassTrackingItems(node: ts.ClassLikeDeclaration) {
		return getState().customByClass.get(node)
	}


	/** Output isolated tracking expressions from an access node. */
	export function outputIsolatedTracking(rawNode: ts.Expression, type: 'get' | 'set'): ts.Expression[] {
		if (!transformContext.helper.access.isAccess(rawNode)
			|| !ObservedChecker.getSelfObserved(rawNode)
		) {
			return []
		}

		let item: CapturedItem = {
			node: rawNode,
			type,
			...transformContext.helper.access.getAccessParts(rawNode),
			referencedAtInternal: false,
		}

		return AccessGrouper.makeExpressions([item], type)
	}


	/** 
	 * Knows that this function should instantly run,
	 * so should optimize it to move some tracking codes outer.
	 */
	export function forceInstantlyRun(rawNode: ts.FunctionLikeDeclaration) {
		getState().forceInstantlyRun.add(rawNode)
	}

	/** Check whether a node as a function should be forced to instantly run. */
	export function isForceInstantlyRun(node: ts.Node): boolean {
		return getState().forceInstantlyRun.has(node)
	}
}
