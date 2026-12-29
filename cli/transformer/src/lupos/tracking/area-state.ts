import ts from 'typescript'
import {getLifecycleDecorator} from '../decorators/decorators'
import {TrackingArea} from './area'
import {TrackingAreaTree, TrackingAreaTypeMask} from './area-tree'
import {defineSessionState, defineSourceFilePrepass, transformContext} from '../../core'
import {FlowInterruptionTypeMask, TrackingHelper} from './helper'
import {ObservedChecker} from './observed-checker'


const LIFE_METHOD_NAMES: ReadonlySet<string> = new Set(['onCreated', 'onConnected', 'onWillDisconnect'])


/** Bare calls disable automatic tracking only in the body that executes them. */
const MANUAL_CALLS = new Set(['trackGet', 'trackSet', 'trackGetOne', 'trackSetOne'])
const manualFunctions = defineSessionState('ManualTracking', () => new WeakSet<ts.Node>())


defineSourceFilePrepass({
	kinds: [ts.SyntaxKind.CallExpression],
	enter(node: ts.CallExpression) {
		if (!ts.isIdentifier(node.expression)
			|| !MANUAL_CALLS.has(node.expression.text)
			|| !MANUAL_CALLS.has(transformContext.helper.getFullText(node.expression))
		) {
			return
		}

		// Match findInstantlyRunInward's function boundaries and exclude parameters.
		for (let child: ts.Node = node, parent = node.parent; parent; child = parent, parent = parent.parent) {
			let boundary = transformContext.helper.isFunctionLike(parent)
			if ((boundary || ts.isSetAccessorDeclaration(parent)) && (parent as ts.FunctionLikeDeclaration).body === child) {
				manualFunctions().add(parent)
			}

			if (boundary) {
				break
			}
		}
	},
})


export class TrackingAreaState {

	readonly area: TrackingArea

	/** 
	 * Whether be included in a constructor function,
	 * or other methods to control life cycle.
	 */
	readonly withinLifeFunction: boolean

	/** 
	 * Whether inside a function that has nothing returned.
	 * If a function returns nothing, we stop tracking it's property getting.
	 * Initialize from a function-like type of area, and broadcast to descendants.
	 * A generator returns an `Iterable`, so it is not nothing returned.
	 */
	readonly stopGetTracking: boolean

	/** 
	 * If a function like area has its own tracking code,
	 * stop any tracking.
	 */
	readonly stopAnyTracking: boolean

	/** 
	 * Whether method has effect decorated.
	 * If a method returns nothing, but decorated by `@effect`,
	 * should also do get tracking for it.
	 */
	readonly effectDecorated: boolean

	/** How flow inside of a area was interrupted. */
	flowInterruptionType: FlowInterruptionTypeMask | 0 = 0

	/** A repeated part can resume in a new update cycle. */
	isSuspendingIteration = false

	/** A labeled jump can bypass the statement following this loop. */
	hasEscapingJump = false

	constructor(area: TrackingArea) {
		this.area = area
		this.withinLifeFunction = this.checkWithinLifeFunction()
		this.stopGetTracking = this.checkStopGetTracking()
		this.stopAnyTracking = this.checkStopAnyTracking()
		this.effectDecorated = this.checkEffectDecorated()

		if (area.type & TrackingAreaTypeMask.FlowInterruption) {
			this.flowInterruptionType = TrackingHelper.getFlowInterruptionType(area.node)
		}

		// Each asynchronous iterator advance suspends without an AwaitExpression.
		if (ts.isForOfStatement(area.node) && area.node.awaitModifier) {
			this.flowInterruptionType |= FlowInterruptionTypeMask.Await
			this.isSuspendingIteration = true
		}
	}

	/** Initializers and for-in/of sources run once, while loop tests run repeatedly. */
	get isRepeatedIterationPart(): boolean {
		let {type, parent} = this.area
		if (type & TrackingAreaTypeMask.IterationExpression) {
			return ts.isWhileStatement(parent!.node) || ts.isDoStatement(parent!.node)
		}

		return !!(type & (TrackingAreaTypeMask.IterationContent
			| TrackingAreaTypeMask.IterationCondition
			| TrackingAreaTypeMask.IterationIncreasement))
	}

	private checkWithinLifeFunction(): boolean {
		let node = this.area.node

		// Inherit from parent area.
		if ((this.area.type & TrackingAreaTypeMask.FunctionLike) === 0) {
			return this.area.parent?.state.withinLifeFunction ?? false
		}

		if (ts.isConstructorDeclaration(node)) {
			return true
		}

		if (!ts.isMethodDeclaration(node)) {
			return false
		}

		let classNode = node.parent
		if (!ts.isClassDeclaration(classNode)) {
			return false
		}

		if (!transformContext.helper.objectLike.isDerivedOf(classNode, 'Component', 'lupos.html')) {
			return false
		}

		let methodName = transformContext.helper.getText(node.name)
		return LIFE_METHOD_NAMES.has(methodName)
	}

	private checkStopGetTracking(): boolean {
		let node = this.area.node
		let parent = this.area.parent

		if (!parent) {
			return false
		}

		// Self is not function, inherit from parent area.
		if ((this.area.type & TrackingAreaTypeMask.FunctionLike) === 0) {
			return parent.state.stopGetTracking ?? false
		}

		// If current area was included by a decorator, treat parent as global area.
		let decorator = transformContext.helper.findOutwardUntil(
			this.area.node,
			parent.node,
			ts.isDecorator
		)

		if (decorator) {
			return false
		}

		let isVoidReturning = transformContext.helper.isVoidReturning(node as ts.FunctionLikeDeclaration)

		// A synchronous Map or Set loop can contribute reads even when its callback returns void.
		if (this.area.type & TrackingAreaTypeMask.InstantlyRunFunction) {
			return parent.state.stopGetTracking || isVoidReturning && !ObservedChecker.isMapSetForEachCallback(node)
		}
		else {
			return isVoidReturning
		}
	}

	private checkStopAnyTracking() {
		let node = this.area.node
		let parent = this.area.parent

		if (!parent) {
			return false
		}

		// Self is not function, inherit from parent area.
		if ((this.area.type & TrackingAreaTypeMask.FunctionLike) === 0) {
			return parent.state.stopAnyTracking ?? false
		}

		return manualFunctions().has(node)
	}

	private checkEffectDecorated(): boolean {
		let node = this.area.node

		// Inherit from parent area.
		if (!ts.isMethodDeclaration(node)) {
			return this.area.parent?.state.effectDecorated ?? false
		}

		let decorator = getLifecycleDecorator(node)
		return !!decorator && transformContext.helper.deco.getName(decorator) === 'effect'
	}

	/** Union with internal contents type. */
	unionFlowInterruptionType(type: FlowInterruptionTypeMask | 0) {
		if (type & FlowInterruptionTypeMask.Return) {
			this.flowInterruptionType |= FlowInterruptionTypeMask.Return
		}

		if (type & FlowInterruptionTypeMask.BreakLike) {

			// Break would not broadcast out of `iteration` and `case`, `default`.
			if (!(
				this.area.type & TrackingAreaTypeMask.IterationContent
				|| this.area.type & TrackingAreaTypeMask.CaseDefaultContent
			)) {
				this.flowInterruptionType |= FlowInterruptionTypeMask.BreakLike
			}
		}

		if (type & FlowInterruptionTypeMask.Yield) {
			this.flowInterruptionType |= FlowInterruptionTypeMask.Yield
		}

		if (type & FlowInterruptionTypeMask.Await) {
			
			// `if (...) await ...`
			if ((type & FlowInterruptionTypeMask.Await)
				&& TrackingAreaTree.mayRunOrNot(this.area.type)
			) {
				this.flowInterruptionType |= FlowInterruptionTypeMask.ConditionalAwait
			}
			else {
				this.flowInterruptionType |= FlowInterruptionTypeMask.Await
			}
		}

		if (type & FlowInterruptionTypeMask.ConditionalAwait) {
			this.flowInterruptionType |= FlowInterruptionTypeMask.ConditionalAwait
		}
	}

	/** 
	 * After a child area is visiting completed, visit it.
	 * returns whether break or return or yield.
	 */
	mergeChildArea(child: TrackingArea) {
		
		// Union never across function declaration.
		if (child.type & TrackingAreaTypeMask.FunctionLike) {
			return 
		}

		let interruption = child.state.flowInterruptionType
		if (interruption & FlowInterruptionTypeMask.Suspension && child.state.isRepeatedIterationPart) {
			this.isSuspendingIteration = true
		}

		this.unionFlowInterruptionType(interruption)
	}

	/** Whether should ignore get tracking. */
	shouldIgnoreGetTracking(): boolean {
		if (this.stopAnyTracking) {
			return true
		}

		// `onCreated`, and not after `await`.
		if (this.withinLifeFunction
			&& (this.flowInterruptionType & (FlowInterruptionTypeMask.Await | FlowInterruptionTypeMask.ConditionalAwait)) === 0
		) {
			return true
		}

		if (this.stopGetTracking && !this.effectDecorated) {
			return true
		}

		return false
	}

	/** Whether should ignore set tracking. */
	shouldIgnoreSetTracking(node: ts.Expression): boolean {
		if (this.stopAnyTracking) {
			return true
		}

		// `onCreated`, and not after `await`.
		if (this.withinLifeFunction
			&& (this.flowInterruptionType & (FlowInterruptionTypeMask.Await | FlowInterruptionTypeMask.ConditionalAwait)) === 0
		) {
			if (transformContext.helper.access.isAccess(node)
				&& transformContext.helper.isThis(node.expression)
			) {
				return true
			}
		}

		return false
	}

	/** Whether break like, or return, or yield like inside. */
	isFlowInterrupted(): boolean {

		// Function never interrupt the flow.
		if (this.area.type & TrackingAreaTypeMask.FunctionLike) {
			return false
		}

		return this.flowInterruptionType > 0
	}
}
