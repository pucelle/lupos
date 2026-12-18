import ts from 'typescript'
import {defineSessionState, transformContext} from './global'
import {defineSourceFilePrepass} from './source-file-prepass'


/** Index the original tree once for containment and execution-order checks. */
export namespace VisitTree {

	/** Only materialize child lists requested by later passes. */
	const getState = defineSessionState('VisitTree', () => ({
		indices: new Map<ts.Node, number>(),
		ends: [] as number[],
		children: new Map<ts.Node, ts.Node[]>(),
	}))

	/** Reserve one slot per node in preorder. */
	export function toChild(node: ts.Node, index: number) {
		let {indices, ends} = getState()
		indices.set(node, index)
		ends.push(index)
	}

	/** Close the inclusive interval when the last descendant has been visited. */
	export function toParent(index: number) {
		let {ends} = getState()
		ends[index] = ends.length - 1
	}

	/** Return the first original child without collecting its siblings. */
	export function getFirstChild(rawParent: ts.Node): ts.Node | undefined {
		return hasNode(rawParent) ? ts.forEachChild(rawParent, child => child) : undefined
	}

	/** Collect direct children in the same order as the prepass. */
	export function getChildNodes(rawParent: ts.Node): ts.Node[] | undefined {
		let {indices, children} = getState()
		let list = children.get(rawParent)
		
		if (!list) {
			if (!indices.has(rawParent)) {
				return undefined
			}

			list = []
			ts.forEachChild(rawParent, child => {
				list!.push(child)
			})
			children.set(rawParent, list)
		}

		return list.length ? list : undefined
	}

	/** Test whether the prepass visited this exact node. */
	export function hasNode(anyNode: ts.Node): boolean {
		return getState().indices.has(anyNode)
	}

	/** Get visit index by a raw node. */
	export function getIndex(rawNode: ts.Node): number {
		return getState().indices.get(rawNode)!
	}

	/** Test strict ancestry using the first node's preorder interval. */
	export function isAncestorOf(rawNode1: ts.Node, rawNode2: ts.Node): boolean {
		let {indices, ends} = getState()
		let start1 = indices.get(rawNode1)!
		let start2 = indices.get(rawNode2)!

		return start1 < start2 && start2 <= ends[start1]
	}

	/** Returns whether `node1` is ancestor of `node2`, or equals `node2`. */
	export function isContains(rawNode1: ts.Node, rawNode2: ts.Node): boolean {
		if (rawNode1 === rawNode2) {
			return true
		}

		return isAncestorOf(rawNode1, rawNode2)
	}

	/** Returns whether `node1` is preceding of `node2` in parent-first order. */
	export function isPrecedingOf(rawNode1: ts.Node, rawNode2: ts.Node): boolean {
		let index1 = getIndex(rawNode1)
		let index2 = getIndex(rawNode2)

		return index1 < index2
	}

	/** 
	 * Returns whether `node1` is preceding of `node2`,
	 * or equals `node2` in parent-first order.
	 */
	export function isPrecedingOfOrEqual(rawNode1: ts.Node, rawNode2: ts.Node): boolean {
		let index1 = getIndex(rawNode1)
		let index2 = getIndex(rawNode2)

		return index1 <= index2
	}

	/** Returns whether `node1` is preceding of `node2` in child-first order. */
	export function isPrecedingOfInChildFirstOrder(rawNode1: ts.Node, rawNode2: ts.Node): boolean {
		if (rawNode1 === rawNode2) {
			return false
		}
		else if (isAncestorOf(rawNode1, rawNode2)) {
			return false
		}
		else if (isAncestorOf(rawNode2, rawNode1)) {
			return true
		}
		else {
			return isPrecedingOf(rawNode1, rawNode2)
		}
	}

	/** 
	 * Returns whether `node1` is preceding of `node2`,
	 * or equals `node2` in child-first order.
	 */
	export function isPrecedingOfOrEqualInChildFirstOrder(rawNode1: ts.Node, rawNode2: ts.Node): boolean {
		if (rawNode1 === rawNode2) {
			return true
		}

		return isPrecedingOfInChildFirstOrder(rawNode1, rawNode2)
	}

	/** 
	 * Returns whether `node1` is preceding of `node2` in run order.
	 * Normally it equals `isPrecedingOfInChildFirstOrder`, except:
	 * `for (;;i++){}`, `i++` will be moved to after `{}`.
	 */
	export function isPrecedingOfInRunOrder(rawNode1: ts.Node, rawNode2: ts.Node): boolean {
		if (rawNode1 === rawNode2) {
			return false
		}
		else if (isAncestorOf(rawNode1, rawNode2)) {
			return false
		}
		else if (isAncestorOf(rawNode2, rawNode1)) {
			return true
		}

		// `for (;;i++){}`, increment `i++` will be moved to after statement `{}`.
		let closestFor = transformContext.helper.findOutward(rawNode1, ts.isForStatement)
		if (closestFor
			&& closestFor.incrementor
			&& isAncestorOf(closestFor, rawNode1)
			&& isAncestorOf(closestFor, rawNode2)
		) {
			if (isContains(closestFor.incrementor, rawNode1)
				&& isContains(closestFor.statement, rawNode2)
			) {
				return false
			}
			else if (isContains(closestFor.incrementor, rawNode2)
				&& isContains(closestFor.statement, rawNode1)
			) {
				return true
			}
		}

		return isPrecedingOf(rawNode1, rawNode2)
	}

	/** 
	 * Returns whether `node1` is preceding of `node2`,
	 * or equals `node2` in child-first order.
	 */
	export function isPrecedingOfOrEqualInRunOrder(rawNode1: ts.Node, rawNode2: ts.Node): boolean {
		if (rawNode1 === rawNode2) {
			return true
		}

		return isPrecedingOfInRunOrder(rawNode1, rawNode2)
	}
}

defineSourceFilePrepass({
	enter: VisitTree.toChild,
	leave: (_, index) => VisitTree.toParent(index),
})
