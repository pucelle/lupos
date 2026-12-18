import ts from 'typescript'
import {VisitTree, DeclarationScopeTree, transformContext} from '../../core'
import {removeFromList} from '../../utils'
import {CapturedItem, isDirectAccessCaptured, TrackingCapturer} from './capturer'
import {TrackingArea} from './area'
import {TrackingAreaTree, TrackingAreaTypeMask} from './area-tree'
import {CapturedHash, CapturedHashing, CapturedHashMap} from './captured-hashing'
import {FlowInterruptionTypeMask} from './helper'


/** 
 * It attaches to each capturer,
 * help to move and modify captured.
 */
export class TrackingCapturerOperator {

	readonly capturer: TrackingCapturer
	readonly area: TrackingArea
	
	constructor(capturer: TrackingCapturer) {
		this.capturer = capturer
		this.area = capturer.area
	}

	/** Normally move captured items to an sibling capturer. */
	moveCapturedTo(toCapturer: TrackingCapturer) {
		let items = this.capturer.captured[0].items
		if (items.length === 0) {
			return
		}

		let group = this.capturer.latestCaptured
		toCapturer.captured[0].items.push(...group.items)
		group.items = []
	}

	/** 
	 * Move captured items to an ancestral, target capturer.
	 * If a node with captured index use local variables and can't be moved, leave it.
	 */
	safelyMoveCapturedOutwardTo(toCapturer: TrackingCapturer) {
		let items = this.capturer.captured[0].items
		if (items.length === 0) {
			return
		}

		let residualItems = this.safelyMoveCapturedItemsOutwardTo(items, toCapturer)
		this.capturer.captured[0].items = residualItems
	}

	/** 
	 * Try to move captured items to self.
	 * `fromCapturer` locates where items move from.
	 * Returns residual items that failed to move.
	 */
	safelyMoveCapturedItemsOutwardTo(items: Iterable<CapturedItem>, toCapturer: TrackingCapturer): CapturedItem[] {
		for (let area: TrackingArea | null = this.area; area && area !== toCapturer.area; area = area.parent) {
			if (area.type & TrackingAreaTypeMask.TemplateFor) return [...items]
		}

		// Note these are declaration scopes, not tracking scopes.
		let fromScope = this.area.getDeclarationScope(true)
		let toScope = toCapturer.area.getDeclarationScope(true)

		let scopesLeaves = DeclarationScopeTree.findWalkingOutwardLeaves(fromScope, toScope)
		let residualItems: CapturedItem[] = []

		// `for (let ... of await ...)`, moves tracking codes after, not before.
		let haveAwaitExpressionInLeaves = false

		for (let scopeLeaves of scopesLeaves) {
			let trackingScope = TrackingAreaTree.get(scopeLeaves.node)
			if (!trackingScope) {
				continue
			}

			if ((trackingScope.type & TrackingAreaTypeMask.Iteration) === 0) {
				continue
			}

			// Preserve the placement of the single iterable read across the implicit await.
			if (this.capturer.captureType === 'get' && ts.isForOfStatement(trackingScope.node) && trackingScope.node.awaitModifier) {
				haveAwaitExpressionInLeaves = true
				break
			}

			let nonContentChildren = trackingScope.children.filter(s => (s.type & TrackingAreaTypeMask.IterationContent) === 0)
			haveAwaitExpressionInLeaves = nonContentChildren.some(s => s.state.flowInterruptionType & FlowInterruptionTypeMask.Await)

			if (haveAwaitExpressionInLeaves) {
				break
			}
		}

		// Locate which captured group should move items to.
		// Find the first item which's toNode in the following, or be ancestor of current node.
		// If can't find, use the last one.
		let group = toCapturer.captured.find(item => {
			return haveAwaitExpressionInLeaves
				? VisitTree.isPrecedingOfOrEqual(this.area.node, item.toNode)
				: VisitTree.isPrecedingOfOrEqualInChildFirstOrder(this.area.node, item.toNode)
		}) ?? toCapturer.latestCaptured

		for (let item of items) {
			let hashed = CapturedHashing.hash(item)

			// Leave scopes which contain any referenced variable.
			if (hashed.usedScopes.some(i => scopesLeaves.includes(i))) {
				residualItems.push(item)
			}
			else {
				group.items.push(item)
			}
		}

		return residualItems
	}

	/** 
	 * Move iteration captured which uses dynamic index declared in for statement outward.
	 * `for (let i; ...) {a[i]}` -> `for (...) {}; track(a, '');`
	 */
	moveDynamicIndexedCapturedOutward(toCapturer: TrackingCapturer) {
		let items = this.capturer.captured[0].items
		if (items.length === 0) {
			return
		}

		let dynamicIndexed: CapturedItem[] = []

		for (let item of items) {

			// Skip static key, only handle dynamic.
			if (typeof item.key !== 'object') {
				continue
			}

			if (!ts.isElementAccessExpression(item.node)) {
				continue
			}

			let index = item.node.argumentExpression
			let isDynamicIndex = !ts.isStringLiteral(index) && !ts.isNumericLiteral(index)
			if (!isDynamicIndex) {
				continue
			}

			dynamicIndexed.push({
				node: item.node,
				type: item.type,
				exp: item.exp,
				key: '',
				optional: item.optional,
				referencedAtInternal: false
			})
		}

		// No need to delete dynamic indexed, will be removed by following repetitive elimination.
		this.safelyMoveCapturedItemsOutwardTo(dynamicIndexed, toCapturer)
	}

	/** Eliminate repetitive captured with an outer hash, and return the resulting hash map. */
	eliminateRepetitiveRecursively(hashMap: CapturedHashMap) {

		// A write before the loop cannot cover the same property on a later iteration.
		let ownHashMap = this.area.type & TrackingAreaTypeMask.TemplateFor || this.area.state.isSuspendingIteration
			? new CapturedHashMap()
			: hashMap.clone()

		let startChildIndex = 0

		for (let group of this.capturer.captured) {
			let hashes: CapturedHash[] = []

			for (let item of group.items) {

				// Has been referenced, will be replaced.
				if (item.referencedAtInternal) {
					continue
				}

				let hashed = CapturedHashing.hash(item)

				if (!ownHashMap.covers(hashed)) {
					ownHashMap.add(hashed)
				}

				hashes.push(hashed)
			}

			// Remove items than have been covered.
			for (let hash of hashes) {
				if (!ownHashMap.has(hash)) {
					removeFromList(group.items, hash.item)
				}
			}

			// Every time after updated hash map,
			// recursively eliminating not processed child contexts in the preceding.
			for (; startChildIndex < this.area.children.length; startChildIndex++) {
				let child = this.area.children[startChildIndex]

				// Child must in the preceding or equal of current group `toNode`.
				if (!VisitTree.isPrecedingOfOrEqual(child.node, group.toNode)) {
					break
				}

				ownHashMap = this.eliminateChild(child, ownHashMap)
			}
			
			// Break by yield or await, clear hash map.
			if (group.breakByAsync) {
				ownHashMap.clear()
			}
		}

		// Last captured item may have wrong `toNode` because it haven't been break.
		// Here ensure to visit all rest child contexts.
		for (; startChildIndex < this.area.children.length; startChildIndex++) {
			let child = this.area.children[startChildIndex]

			// Not function, or instantly run function.
			if ((child.type & TrackingAreaTypeMask.FunctionLike) === 0
				|| (child.type & TrackingAreaTypeMask.InstantlyRunFunction)
			) {
				ownHashMap = this.eliminateChild(child, ownHashMap)
			}
		}

		return ownHashMap
	}

	/** Only a template expression that always runs can cover later reads. */
	private eliminateChild(child: TrackingArea, previous: CapturedHashMap): CapturedHashMap {
		let next = child.capturer.operator.eliminateRepetitiveRecursively(previous)

		if (child.type & TrackingAreaTypeMask.TemplateExpression && !TrackingAreaTree.mayRunOrNot(child.type)) {
			return next
		}

		return previous
	}

	/** Get private captured of captured item. */
	getPrivatePropertyCaptured(item: CapturedItem, ofClass: ts.ClassLikeDeclaration):
		{node: ts.Node, key: string, type: 'get' | 'set'} | undefined
	{
		let {node, type, key} = item

		// Only static property captures can be eliminated.
		if (typeof key !== 'string' || !isDirectAccessCaptured(item)) {
			return undefined
		}

		let propertyNode = transformContext.helper.access.getPropertyNode(node as ts.PropertyAccessExpression | ts.ElementAccessExpression)
		let propDecls = transformContext.helper.symbol.resolveDeclarations(propertyNode, transformContext.helper.isPropertyOrGetSetAccessor)
		if (!propDecls || propDecls.length === 0) {
			return undefined
		}

		let propOfClass = propDecls.every(p => p.parent === ofClass)
		if (!propOfClass) {
			return undefined
		}

		let allBePrivate = propDecls.every(p => {
			return p.modifiers
				&& p.modifiers.find((n: ts.ModifierLike) => n.kind === ts.SyntaxKind.PrivateKeyword)
		})

		if (!allBePrivate) {
			return undefined
		}

		return {
			key,
			node,
			type,
		}
	}

	/** Remove original property captures without removing explicit dependencies on them. */
	removeAccessCapturedRecursively(toRemove: Set<ts.Node>) {
		for (let item of this.capturer.captured) {
			item.items = item.items.filter(item => {
				if (!isDirectAccessCaptured(item)) {
					return true
				}

				if (toRemove.has(item.node)) {
					return false
				}

				return true
			})
		}

		for (let child of this.area.children) {
			child.capturer.operator.removeAccessCapturedRecursively(toRemove)
		}
	}
}
