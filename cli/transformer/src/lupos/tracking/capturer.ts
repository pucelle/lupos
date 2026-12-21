import ts from 'typescript'
import {InterpolationPosition, VisitTree, Packer, transformSession, transformContext} from '../../core'
import {TrackingArea} from './area'
import {TrackingAreaTree, TrackingAreaTypeMask} from './area-tree'
import {TrackingEmitter} from './emitter'
import {TrackingReferences} from './references'
import {Optimizer} from './optimizer'
import {TrackingAreaState} from './area-state'
import {TrackingCapturerOperator} from './capturer-operator'
import {LogicalAssignment} from './logical-assignment'
import {FlowInterruptionTypeMask} from './helper'


/** Captured item, will be inserted to a position. */
export interface CapturedGroup {
	position: InterpolationPosition
	items: CapturedItem[]

	/** Whether output captured expressions to. */
	toNode: ts.Node

	/** Test whether have been break by async codes. */
	breakByAsync: boolean
}

/** Each capture index and capture type. */
export interface CapturedItem {

	/** Always raw node. */
	node: ts.Expression

	/** Tracking type. */
	type: 'get' | 'set'

	/** Tracked receiver, which may be a synthetic expression. */
	exp: ts.Expression

	/** Work with `exp` to specify which key to track. */
	key: string | number | ts.Expression

	/** Whether `a?.b`. */
	optional: boolean

	/** 
	 * Whether have reference internal.
	 * If `true`, will prevent it from optimization.
	 */
	referencedAtInternal: boolean
}


/** Whether the capture tracks the original access itself rather than an explicit receiver dependency. */
export function isDirectAccessCaptured(item: CapturedItem): boolean {
	if (!transformContext.helper.access.isAccess(item.node)) {
		return false
	}

	let {exp, key} = transformContext.helper.access.getAccessParts(item.node)
	return item.exp === exp && item.key === key
}


/** 
 * It attaches to each area,
 * Captures get and set expressions, and remember reference variables.
 */
export class TrackingCapturer {
	readonly area: TrackingArea
	readonly operator: TrackingCapturerOperator

	/** These properties can only be visited outside by `TrackingCapturerOperator`. */
	captured: CapturedGroup[] = []

	/** Descendant captures may later move to this area. */
	active = false

	/** Empty leaves need no group until a capture or control-flow boundary occurs. */
	get latestCaptured(): CapturedGroup {
		return this.captured.at(-1) ?? this.startGroup()
	}

	captureType: 'get' | 'set' | 'both' | 'none' | 'not-determined' = 'not-determined'

	/** 
	 * Whether accepted await interruption.
	 * Only immediate getting is meaningful, other getting should not be tracked.
	 */
	preventGettingAfterAwait: boolean = false

	constructor(area: TrackingArea, state: TrackingAreaState) {
		this.area = area
		this.operator = new TrackingCapturerOperator(this)

		this.initCaptureType(state)

		// Broadcast `preventGettingAfterAwait` to child capturers, but not to function.
		if (area.parent && area.parent.capturer.preventGettingAfterAwait && !(area.type & TrackingAreaTypeMask.FunctionLike)) {
			this.preventGettingAfterAwait = true
		}
	}

	/** Preserve boundaries even when an earlier group was empty. */
	private startGroup() {
		let group: CapturedGroup = {
			position: InterpolationPosition.Before,
			items: [],
			toNode: transformSession.sourceFile,
			breakByAsync: false,
		}
		this.captured.push(group)
		return group
	}

	/** Transfer from some captured properties to child. */
	private initCaptureType(state: TrackingAreaState) {
		let parent = this.area.parent

		// Source file.
		if (!parent) {
			this.captureType = 'none'
		}

		// Inside a `@effect method(){...}`.
		else if (state.effectDecorated) {
			this.captureType = 'both'
		}

		// Not instantly run function-like area not inherit capture type.
		else if (this.area.type & TrackingAreaTypeMask.FunctionLike
			&& !(this.area.type & TrackingAreaTypeMask.InstantlyRunFunction)
		) {
			this.captureType = 'not-determined'
		}

		// Broadcast downward capture type from function-like area,
		// or instantly run function-like area like function not exist.
		else {
			this.captureType = parent.capturer.captureType
		}
	}

	/** Every time capture a new index, check type and may toggle capture type. */
	private addCaptureType(type: 'get' | 'set') {

		// Broadcast downward from closest function-like area,
		// to all get-type descendants exclude non-instantly run functions.
		if (type === 'set' && (this.captureType === 'get' || this.captureType === 'not-determined')) {
			let closest = this.area.closestNonInstantlyRunFunction!

			let walking = TrackingAreaTree.walkInwardChildFirst(closest, c => {

				// Topmost area is always persist.
				if (c === closest) {
					return true
				}

				// Skip set region.
				if (c.capturer.captureType === 'set') {
					return false
				}

				// Skip inner function.
				if (c.type & TrackingAreaTypeMask.FunctionLike
					&& (c.type & TrackingAreaTypeMask.InstantlyRunFunction) === 0
				) {
					return false
				}

				return true
			})
			
			for (let descent of walking) {
				descent.capturer.switchFromGetToSetCaptureType()
			}
		}
		else if (this.captureType === 'not-determined') {
			this.captureType = type
		}
	}

	/** Whether should capture with specified type. */
	shouldCapture(type: 'get' | 'set'): boolean {

		// If not within a function-like, should never capture.
		if (this.captureType === 'none') {
			return false
		}

		if (this.preventGettingAfterAwait && type === 'get') {
			return false
		}

		if (this.captureType === 'set' && type === 'get') {
			return false
		}
		else {
			return true
		}
	}

	/** Capture independent receiver keys without constructing a destructuring path. */
	captureReceiver(node: ts.PropertyAccessExpression | ts.ElementAccessExpression, type: 'get' | 'set', keys?: readonly string[]) {
		let optional = !!node.questionDotToken
		if (!keys) {
			this.captureKey(node, type, node.expression, '', optional)
		}
		else {
			for (let key of keys) {
				this.captureKey(node, type, node.expression, key, optional)
			}
		}
	}

	/** Record one dependency, including the common whole-object case. */
	captureKey(node: ts.Expression, type: 'get' | 'set', exp: ts.Expression, key: CapturedItem['key'], optional: boolean) {
		this.active = true
		this.addCaptureType(type)
		this.latestCaptured.items.push({node, type, exp, key, optional, referencedAtInternal: false})
	}

	/** Capture a node. */
	capture(
		rawNode: ts.Expression,
		type: 'get' | 'set',
		exp: ts.Expression,
		keys: (string | number | ts.Expression)[],
		optional: boolean
	) {
		for (let i = 0; i < keys.length; i++) {
			let key = keys[i]
			this.captureKey(rawNode, type, exp, key, optional)

			if (i < keys.length - 1) {
				exp = Packer.createAccessNode(exp, key, optional)
				optional = false
			}
		}
	}

	/** Whether has captured some nodes. */
	hasCaptured(): boolean {
		return this.captured.some(item => item.items.length > 0)
	}

	/** Walk for captured item for self and all descendants. */
	*walkCapturedRecursively():	Iterable<CapturedItem>	{
		for (let group of this.captured) {
			yield* group.items
		}

		for (let child of this.area.children) {
			yield* child.capturer.walkCapturedRecursively()
		}
	}

	/** Switch capture type to `set` from `get`. */
	private switchFromGetToSetCaptureType() {
		this.captureType = 'set'

		// Clean captured items, but keep empty captured for optimization.
		for (let group of this.captured) {
			group.items = []
		}
	}

	/** Insert captured nodes to specified position. */
	breakCaptured(atNode: ts.Node, flowInterruptedBy: FlowInterruptionTypeMask | 0) {

		// Even no nodes captured, still break.
		// Later may append nodes to this item.

		// Conditional can't be break, it captures only condition expression.
		// This is required, or inner captured can't be moved to head, and cause interpolation issue.
		if (this.area.type & TrackingAreaTypeMask.Conditional
			|| this.area.type & TrackingAreaTypeMask.Switch
		) {
			return
		}

		this.latestCaptured.toNode = atNode
		
		this.latestCaptured.breakByAsync = (flowInterruptedBy & FlowInterruptionTypeMask.Suspension) > 0

		this.startGroup()

		this.preventGettingAfterAwait = this.preventGettingAfterAwait || (flowInterruptedBy & FlowInterruptionTypeMask.Await) > 0
	}

	/** Before each area will exit. */
	beforeExit() {
		if (this.active || this.captured.length) {
			this.endCapture()
		}

		if (!this.active) {
			return
		}
		if (this.area.parent) {
			this.area.parent.capturer.active = true
		}

		if (this.area.type & TrackingAreaTypeMask.SourceFile) {

			// Do reference and optimization, ensure child-first then self.
			for (let descent of TrackingAreaTree.walkInwardChildFirst(this.area, area => area.capturer.active)) {
				descent.capturer.preProcessCaptured()
			}

			new TrackingEmitter().emit(this.area)
		}
	}

	/** Prepare latest captured item. */
	private endCapture() {
		let item = this.latestCaptured
		let node = this.area.node
		let area = this.area

		item.toNode = node
		
		// For function declaration, insert to function body.
		// Or if within function parameter, insert to function body.
		if ((area.type & TrackingAreaTypeMask.FunctionLike) === 0) {
			let closestArea = TrackingAreaTree.findClosestPositionToAddStatements(node, InterpolationPosition.After, area, true).area
			if (closestArea.type & TrackingAreaTypeMask.FunctionLike) {
				let fn = closestArea.node as ts.FunctionLikeDeclarationBase

				// Node not within body.
				if (fn.body && !VisitTree.isContains(fn.body, area.node)) {
					area = closestArea
				}
			}
		}

		if (area.type & TrackingAreaTypeMask.FunctionLike) {
			let body = (area.node as ts.FunctionLikeDeclarationBase).body

			// Abstract function or function type declaration has no body.
			if (body) {
				item.toNode = body

				if (ts.isBlock(body)) {
					item.position = InterpolationPosition.Append
				}
				else {
					item.position = InterpolationPosition.After
				}
			}
		}

		// Insert before whole content of target capturer.
		// Normally codes will be moved outward on optimization step.
		// This codes can avoid no error occurred even no optimization.
		else if (area.type & TrackingAreaTypeMask.FlowInterruption
			|| area.type & TrackingAreaTypeMask.Conditional
			|| area.type & TrackingAreaTypeMask.Switch
			|| area.type & TrackingAreaTypeMask.TemplateExpression
			|| area.type & TrackingAreaTypeMask.TemplateFor
		) {
			item.position = InterpolationPosition.Before
		}

		// Can put statements, insert to the end of statements.
		else if (Packer.canPutStatements(node)) {
			item.position = InterpolationPosition.Append
		}

		// Insert to the end.
		else {
			item.position = InterpolationPosition.After
		}
	}

	/** 
	 * Iterate captured items than runs immediately and always run.
	 * If meets any conditions, or `await` or `yield`, stop iteration.
	 * Ignores those which will be referenced.
	 */
	*iterateNotReferencedImmediateRunAndAlwaysRunCapturedItems(): Iterable<CapturedItem> {
		for (let item of this.captured[0]?.items.slice() ?? []) {

			// Has been referenced, will be replaced.
			if (item.referencedAtInternal) {
				continue
			}

			yield item
		}
	}

	/** Process current captured, step 1. */
	private preProcessCaptured() {

		// Run in child-first order is important, checking references step may
		// add more variables, and adjust captured.
		this.checkReferences()

		// Must after reference step, reference step will look for position,
		// which requires captured stay at their area.
		Optimizer.optimize(this.area)
	}

	/** Check captured and reference if needs. */
	private checkReferences() {
		for (let group of this.captured) {
			let previous: CapturedItem | undefined

			for (let item of group.items) {
				if (LogicalAssignment.matches(item)) {
					item.referencedAtInternal = true
					previous = undefined
					continue
				}

				// Adjacent named keys of one invocation share the same evaluation point.
				if (previous && previous.node === item.node && previous.exp === item.exp
					&& previous.type === item.type && typeof item.key === 'string'
				) {
					item.referencedAtInternal = previous.referencedAtInternal
					continue
				}

				previous = typeof item.key === 'string' ? item : undefined
				if (!TrackingReferences.referenceGetter(item)) {
					TrackingReferences.mayReferenceExp(item.exp, group.toNode, this.area)
				}

				if (typeof item.key === 'object') {
					TrackingReferences.mayReferenceExp(item.key, group.toNode, this.area)
				}

				item.referencedAtInternal = TrackingReferences.hasInternalReferenced(item.exp)

				if (typeof item.key === 'object') {
					item.referencedAtInternal ||= TrackingReferences.hasInternalReferenced(item.key)
				}
			}
		}
	}
}
