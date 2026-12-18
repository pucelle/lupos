import type ts from 'typescript'
import {defineSessionState, VisitTree} from '../../core'
import {getTrackingTraversal} from './traversal'
import {TrackingArea} from './area'
import {ListMap} from '../../lupos-ts-module'
import {TrackingAreaTypeMask} from './area-tree'


/** 
 * Describe a tracking range, which starts from a node, and ends at another node.
 * Sometimes a single node can't cover complex tracking area, so we have a range as an addition.
 */
export interface TrackingRange {
	id: number
	container: ts.Node
	startNode: ts.Node
	endNode: ts.Node
	areaType: TrackingAreaTypeMask
}


export namespace TrackingRanges {

	/** State shared by TrackingRanges operations within one source file. */
	const getState = defineSessionState('TrackingRanges', () => ({
		rangeIdSeed: 0,
		areasById: new Map<number, TrackingArea>(),
	}))


	/** 
	 * Mark a area by node range, later will be made as a `Range` area.
	 * Note must mark before area visitor visit it.
	 * Return range id.
	 */
	export function markRange(
		container: ts.Node,
		startNode: ts.Node,
		endNode: ts.Node,
		areaType: 0 | TrackingAreaTypeMask
	): number {
		let traversal = getTrackingTraversal()
		let rangesByStart = traversal.rangesByStart ??= new ListMap()
		let existed = rangesByStart.get(startNode)

		let sameRange = existed?.find(r => r.startNode === startNode && r.endNode === endNode)
		if (sameRange) {
			sameRange.areaType |= areaType
			return sameRange.id
		}

		let id = ++getState().rangeIdSeed

		rangesByStart.add(startNode, {
			id,
			container,
			startNode,
			endNode,
			areaType: areaType | TrackingAreaTypeMask.Range,
		})

		if (existed) {
			existed.sort((a, b) => {

				// Order by wider -> narrower.
				return VisitTree.isPrecedingOfInChildFirstOrder(a.endNode, b.endNode) ? 1 : -1
			})
		}

		return id
	}

	/** Whether a node belongs to an already marked range of the given kind. */
	export function isInsideRange(node: ts.Node, type: TrackingAreaTypeMask): boolean {
		let ranges = getTrackingTraversal().rangesByStart
		if (!ranges) {
			return false
		}

		for (let range of ranges.values()) {
			if (range.areaType & type && node.pos >= range.startNode.pos && node.end <= range.endNode.end) {
				return true
			}
		}
		return false
	}

	/** Get tracking area by range id. */
	export function setAreaByRangeId(id: number, area: TrackingArea) {
		return getState().areasById.set(id, area)
	}

	/** Set tracking area by range id. */
	export function getAreaByRangeId(id: number): TrackingArea | undefined {
		return getState().areasById.get(id)
	}
}
