import type ts from 'typescript'
import {defineSessionState} from '../../core'
import {ListMap} from '../../lupos-ts-module'
import type {TrackingArea} from './area'
import type {TrackingAreaTypeMask} from './area-tree'
import type {CapturedItem} from './capturer'
import type {TrackingRange} from './ranges'


/** Sparse indexes can receive registrations even while the file is being visited. */
export interface TrackingTraversal {
	current: TrackingArea | null
	areas: ListMap<ts.Node, TrackingArea>
	additionalTypes?: Map<ts.Node, 0 | TrackingAreaTypeMask>
	rangesByStart?: ListMap<ts.Node, TrackingRange>
	customCaptured?: ListMap<ts.Node, CapturedItem>
}


/** Share one lookup across the tracking operations for each node entry or exit. */
export const getTrackingTraversal = defineSessionState<TrackingTraversal>('TrackingTraversal', () => ({
	current: null,
	areas: new ListMap(),
}))
