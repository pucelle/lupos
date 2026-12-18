import ts from 'typescript'
import {Hashing, InterpolationContentType, Interpolator, InterpolationPosition, VisitTree} from '../../core'
import {AccessGrouper} from './access-grouper'
import type {TrackingArea} from './area'
import {TrackingAreaTree} from './area-tree'
import {CapturedHashing} from './captured-hashing'
import type {CapturedGroup, CapturedItem} from './capturer'
import {LogicalAssignment} from './logical-assignment'
import {TrackingPatch} from './patch'
import {TrackingReferences} from './references'
import {RepeatedTracking} from './repeated'


/** Group optimized captures at their final positions for one source file. */
export class TrackingEmitter {

	/** Preserve the order of insertions at each node. */
	private pendingOutput = new Map<ts.Node, Map<InterpolationPosition, CapturedItem[]>>()

	/** Schedule each area once all reference and movement decisions are final. */
	emit(root: TrackingArea) {
		for (let area of TrackingAreaTree.walkInwardSelfFirst(root, area => area.capturer.active)) {
			for (let group of area.capturer.captured) {
				if (group.items.length) {
					this.outputCapturedGroup(area, group)
				}
			}
		}

		// Choose imports after grouping every capture at its final output position.
		for (let [toNode, positions] of this.pendingOutput) {
			for (let [position, items] of positions) {
				let expressions = this.makeCapturedExps(items, toNode)

				Interpolator.add(toNode, {
					position,
					contentType: InterpolationContentType.Tracking,
					exps: () => expressions,
				})
			}
		}
	}

	/** Add each `captured` group. */
	private outputCapturedGroup(area: TrackingArea, group: CapturedGroup) {
		let oldToNode = group.toNode
		let newPosition = TrackingAreaTree.findClosestPositionToAddStatements(oldToNode, group.position, area, true)
		let itemsInsertToOldPosition: CapturedItem[] = []
		let itemsInsertToNewPosition: CapturedItem[] = []

		let items = group.items.filter(item => {
			return !TrackingPatch.hasIgnored(item.node)
				&& !TrackingPatch.hasIgnored(item.exp)
		})

		// Save set type will covers get type.
		if (area.capturer.captureType === 'both') {
			items = this.coversSameGetTypeBySet(items)
		}

		items = items.filter(item => {
			if (LogicalAssignment.emit(item) || TrackingReferences.emitInlineRead(item)) {
				return false
			}

			// A computed optional index only exists within its guarded argument.
			let index = TrackingReferences.getGuardedIndex(item.exp)
			if (index) {
				this.addPendingOutput(index, InterpolationPosition.After, [item])
				return false
			}

			return true
		})

		items = RepeatedTracking.prepare(items, area, oldToNode, group.position)

		if (newPosition && newPosition.toNode !== oldToNode) {
			for (let item of items) {
				let hashed = Hashing.hashMayNewNode(item.exp, item.node)
				let usedDeclarations = hashed.usedDeclarations

				if (typeof item.key === 'object') {
					let keyHash = Hashing.hashMayNewNode(item.key, item.node)
					usedDeclarations = [...usedDeclarations, ...keyHash.usedDeclarations]
				}

				// Only when all used nodes in the preceding of new index.
				let canMove = usedDeclarations.every(usedIndex => VisitTree.isPrecedingOf(usedIndex, newPosition.toNode))

				if (canMove) {
					itemsInsertToNewPosition.push(item)
				}
				else {
					itemsInsertToOldPosition.push(item)
				}
			}
		}
		else {
			itemsInsertToOldPosition = items
		}

		if (itemsInsertToNewPosition.length > 0) {
			this.addPendingOutput(
				newPosition!.toNode,
				newPosition!.position,
				itemsInsertToNewPosition
			)
		}

		if (itemsInsertToOldPosition.length > 0) {
			this.addPendingOutput(oldToNode, group.position, itemsInsertToOldPosition)
		}
	}

	/** 
	 * Batch captured items that will be emitted at the same position.
	 * E.g., all `${...}` should be inserted before the first.
	 */
	private addPendingOutput(
		toNode: ts.Node,
		position: InterpolationPosition,
		items: CapturedItem[]
	) {
		let positionMap = this.pendingOutput.get(toNode)
		if (!positionMap) {
			positionMap = new Map()
			this.pendingOutput.set(toNode, positionMap)
		}

		let pendingItems = positionMap.get(position)
		if (pendingItems) {
			pendingItems.push(...items)
			return
		}

		pendingItems = [...items]
		positionMap.set(position, pendingItems)
	}

	/** 
	 * For `@effect` and tracks both get and set type of same expression, will ignores get type.
	 * E.g., `a++`, will removes `trackGet(a)`.
	 */
	private coversSameGetTypeBySet(items: CapturedItem[]) {
		let writes = new Set<string>()

		let keys = items.map(item => {
			let hash = CapturedHashing.hash(item)
			let key = hash.expHashKey + '[' + (hash.keyHashKey ?? '*') + ']'
			if (item.type === 'set') {
				writes.add(key)
			}

			return key
		})

		return items.filter((item, index) => item.type === 'set' || !writes.has(keys[index]))
	}

	/** Transfer specified captured items to specified position. */
	private makeCapturedExps(items: CapturedItem[], atNode: ts.Node): ts.Expression[] {
		let getItems: CapturedItem[] = []
		let setItems: CapturedItem[] = []
		
		for (let item of items) {
			let target = item.type === 'get' ? getItems : setItems
			target.push(item)
		}

		return [
			...AccessGrouper.makeExpressions(getItems, 'get', atNode),
			...AccessGrouper.makeExpressions(setItems, 'set', atNode),
		]
	}
}
