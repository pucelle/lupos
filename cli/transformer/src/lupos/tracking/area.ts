import ts from 'typescript'
import {isUntrackedProperty} from '../decorators/untracked'
import {ObservedChecker} from './observed-checker'
import {DeclarationScope, DeclarationScopeTree, transformContext, VisitTree} from '../../core'
import {TrackingAreaState} from './area-state'
import {TrackingAreaTypeMask} from './area-tree'
import {CapturedItem, isDirectAccessCaptured, TrackingCapturer} from './capturer'
import {TrackingRange} from './ranges'
import {TrackingPatch} from './patch'
import {FlowInterruptionTypeMask} from './helper'
import {getArgumentTracking, getParameterPlan} from './arguments'
import {AccessNode} from '../../lupos-ts-module'
import {MethodTrackingFlags} from '../../lupos-ts-module/helper/method-tracking'


/** A node can introduce its own dependency and also be an argument of a parent operation. */
const OWN_CAPTURE = new Uint8Array(ts.SyntaxKind.Count)
const PARENT_CAPTURE = new Uint8Array(ts.SyntaxKind.Count)

for (let kind of [
	ts.SyntaxKind.PropertyAccessExpression, ts.SyntaxKind.ElementAccessExpression,
	ts.SyntaxKind.VariableDeclaration, ts.SyntaxKind.CallExpression, ts.SyntaxKind.NewExpression,
	ts.SyntaxKind.BinaryExpression, ts.SyntaxKind.PrefixUnaryExpression,
	ts.SyntaxKind.PostfixUnaryExpression, ts.SyntaxKind.DeleteExpression,
]) {
	OWN_CAPTURE[kind] = 1
}

for (let kind of [
	ts.SyntaxKind.ElementAccessExpression, ts.SyntaxKind.CallExpression,
	ts.SyntaxKind.SpreadElement, ts.SyntaxKind.SpreadAssignment, ts.SyntaxKind.ForOfStatement,
]) {
	PARENT_CAPTURE[kind] = 1
}


/** 
 * A source file, a method, or a namespace, a function, an arrow function
 * initialize a tracking area.
 * Otherwise, a logic or a flow statement will also initialize a tracking area.
 */
export class TrackingArea {

	readonly type: TrackingAreaTypeMask
	readonly node: ts.Node
	readonly parent: TrackingArea | null
	readonly range: TrackingRange | null
	readonly children: TrackingArea[] = []
	readonly state: TrackingAreaState
	readonly capturer: TrackingCapturer

	/** 
	 * Self or closest ancestral area, which's type is function-like,
	 * and should normally non-instantly run.
	 */
	readonly closestNonInstantlyRunFunction: TrackingArea | null

	constructor(
		type: TrackingAreaTypeMask,
		rawNode: ts.Node,
		parent: TrackingArea | null,
		range: TrackingRange | null
	) {
		this.type = type
		this.node = rawNode
		this.parent = parent
		this.range = range

		this.state = new TrackingAreaState(this)
		this.capturer = new TrackingCapturer(this, this.state)

		let beNonInstantlyRunFunction = (type & TrackingAreaTypeMask.FunctionLike)
			&& (type & TrackingAreaTypeMask.InstantlyRunFunction) === 0
		
		this.closestNonInstantlyRunFunction = beNonInstantlyRunFunction
			? this
			: parent?.closestNonInstantlyRunFunction ?? null

		if (parent) {
			parent.enterChild(this)
		}
	}

	/** 
	 * Get declaration area for putting declarations.
	 * For function area, it returns the scope of function body.
	 */
	getDeclarationScope(resolveFromFnToBody: boolean): DeclarationScope {
		if (resolveFromFnToBody && (this.type & TrackingAreaTypeMask.FunctionLike) && ts.isFunctionLike(this.node)
			&& 'body' in this.node && this.node.body
		) {
			return DeclarationScopeTree.findClosest(this.node.body)
		}
		else {

			// Found may be also a function.
			let closest = DeclarationScopeTree.findClosest(this.node)
			if (resolveFromFnToBody && transformContext.helper.isFunctionLike(closest.node) && closest.node.body) {
				return DeclarationScopeTree.findClosest(closest.node.body)
			}
			else {
				return closest
			}
		}
	}

	/** 
	 * Call after children areas are ready,
	 * and current area will exit.
	 */
	beforeExit() {
		this.capturer.beforeExit()

		if (this.parent) {
			this.parent.leaveChild(this)
		}
	}

	/** Enter a child area. */
	enterChild(child: TrackingArea) {
		this.children.push(child)
	}

	/** Leave a child area. */
	leaveChild(child: TrackingArea) {
		this.state.mergeChildArea(child)

		if (child.state.isFlowInterrupted()) {
			this.capturer.breakCaptured(child.node, child.state.flowInterruptionType)
		}
	}

	/** 
	 * Visit area node and each descendant node inside current area.
	 * When visiting a node, child nodes of this node have visited.
	 */
	visitNode(rawNode: ts.Node, custom?: CapturedItem[]) {

		// Empty `return`.
		if (ts.isReturnStatement(rawNode)) {
			if (!rawNode.expression) {
				this.state.unionFlowInterruptionType(FlowInterruptionTypeMask.Return)
				this.capturer.breakCaptured(rawNode, FlowInterruptionTypeMask.Return)
			}
		}

		// `break` or `continue`.
		else if (ts.isBreakOrContinueStatement(rawNode)) {
			if (rawNode.label) {
				this.markEscapedLoops(rawNode.label)
			}

			this.state.unionFlowInterruptionType(FlowInterruptionTypeMask.BreakLike)
			this.capturer.breakCaptured(rawNode, FlowInterruptionTypeMask.BreakLike)
		}

		// Flow interruption still affects surrounding areas even when captures are disabled.
		if (this.state.stopAnyTracking || this.capturer.captureType === 'none') {
			return
		}

		if (OWN_CAPTURE[rawNode.kind]) {
			this.visitOwnNode(rawNode)
		}

		if (rawNode.parent && PARENT_CAPTURE[rawNode.parent.kind]) {
			this.visitParentContext(rawNode)
		}

		if (custom) {
			this.visitCustomTracking(custom)
		}
	}

	/** Only these syntax kinds can introduce captures independently of their parent. */
	private visitOwnNode(node: ts.Node) {
		switch (node.kind) {
			case ts.SyntaxKind.PropertyAccessExpression:
			case ts.SyntaxKind.ElementAccessExpression:
				this.visitAccess(node as AccessNode)
				break

			case ts.SyntaxKind.VariableDeclaration:
				this.visitDeclaration(node as ts.VariableDeclaration)
				break

			case ts.SyntaxKind.CallExpression:
			case ts.SyntaxKind.NewExpression:
				this.visitCall(node as ts.CallExpression | ts.NewExpression)
				break

			case ts.SyntaxKind.BinaryExpression:
			case ts.SyntaxKind.PrefixUnaryExpression:
			case ts.SyntaxKind.PostfixUnaryExpression:
			case ts.SyntaxKind.DeleteExpression:
				if (transformContext.helper.assign.isAssignment(node)) {
					for (let to of transformContext.helper.assign.getToExpressions(node)) {
						if (transformContext.helper.access.isAccess(to)) {
							this.mayAddAccessTracking(to, 'set')
						}
					}
				}
		}
	}

	/** Collection writes still matter in functions that suppress ordinary reads. */
	private visitAccess(node: AccessNode) {
		let read = this.canCaptureGet()
		if (!read && !this.canCaptureSet(node)) {
			return
		}

		let effects = transformContext.helper.access.getElementsAccess(node)
		if (effects) {
			let get = read && (effects.flags & MethodTrackingFlags.Read)
			let set = (effects.flags & MethodTrackingFlags.Write) && this.canCaptureSet(node)
			if ((!get && !set) || !ObservedChecker.getElementsObserved(node.expression)) {
				return
			}

			if (get) {
				this.capturer.captureReceiver(node, 'get', effects.reads)
			}
			if (set) {
				this.capturer.captureReceiver(node, 'set', effects.writes)
			}
		}
		else if (read && !ts.isElementAccessChain(node) && !transformContext.helper.assign.isWithinAssignmentTo(node)) {
			this.mayAddAccessTracking(node, 'get')
		}
	}

	/** Destructuring reads its source through each binding's key path. */
	private visitDeclaration(node: ts.VariableDeclaration) {
		if (!node.initializer || ts.isIdentifier(node.name) || !this.canCaptureGet()) {
			return
		}

		for (let item of transformContext.helper.variable.walkDeconstructedDeclarationItems(node)) {
			if (item.initializer && item.keys.length > 0) {
				let binding = item.node.parent
				if (ts.isBindingElement(binding) && isUntrackedProperty(ObservedChecker.getBindingProperty(binding)?.declarations)) {
					continue
				}

				this.mayAddTracking(item.node, 'get', item.initializer, item.keys)
			}
		}
	}

	/** Check ordinary own-property calls and arguments with observation annotations. */
	private visitCall(rawNode: ts.CallExpression | ts.NewExpression) {
		if (ts.isCallExpression(rawNode) && !ts.isCallChain(rawNode)) {
			this.visitOwnPropertyCall(rawNode)
		}

		let args = rawNode.arguments
		if (!args?.length) {
			return
		}

		let helper = transformContext.helper
		let parameters = helper.parameter.getCallParameters(rawNode)
		if (!parameters?.length) {
			return
		}

		let plan = getParameterPlan(parameters)
		if (!plan) {
			return
		}

		// Decide before capturing anything, so the fallback never replays a write.
		if (plan !== 'complex' && args.every((arg, i) => !plan[i] || ts.isIdentifier(arg) || helper.access.isAccess(arg))) {
			for (let i = 0; i < args.length && i < plan.length; i++) {
				let type = plan[i]
				if (type) {
					this.mayAddTracking(args[i], type, args[i], [''])
				}
			}
		}
		else {
			for (let {arg, typeNode} of helper.parameter.walkDeconstructedArgumentTypeItems(args, parameters)) {
				if (typeNode && (ts.isIdentifier(arg) || helper.access.isAccess(arg))) {
					let type = getArgumentTracking(typeNode)
					if (type) {
						this.mayAddTracking(arg, type, arg, [''])
					}
				}
			}
		}
	}

	/** An optional call must capture in the area of its key argument. */
	private visitOwnPropertyCall(call: ts.CallExpression, child?: ts.Node) {
		if (!this.canCaptureGet()) {
			return
		}

		let access = transformContext.helper.access
		let own = access.getOwnPropertyReadAccess(call)
		if (own && (!child || own.keyNode === child)) {
			let optional = access.isAccess(call.expression) && !!call.expression.questionDotToken
			this.mayAddTracking(call, 'get', own.exp, [own.key], optional)
		}
	}

	/** Check expressions whose parent determines the dependency. */
	private visitParentContext(node: ts.Node) {
		let parent = node.parent
		switch (parent?.kind) {
			case ts.SyntaxKind.ElementAccessExpression:
				if (ts.isElementAccessChain(parent) && parent.argumentExpression === node) {
					this.mayAddAccessTracking(parent, 'get')
				}
				return

			case ts.SyntaxKind.CallExpression:
				if (ts.isCallChain(parent)) {
					this.visitOwnPropertyCall(parent, node)
				}
				break

			case ts.SyntaxKind.SpreadElement:
			case ts.SyntaxKind.SpreadAssignment:
			case ts.SyntaxKind.ForOfStatement:
				break

			default:
				return
		}

		let type = transformContext.helper.access.getAllElementsAccessType(node)
		if (type) {
			let expression = node as ts.Expression
			this.mayAddTracking(expression, type, expression, [''])
		}
	}

	/** Template visitors can attach dependencies to an otherwise unrelated expression. */
	private visitCustomTracking(items: CapturedItem[]) {
		for (let item of items) {

			// Ignored placeholders still inform private-property optimization.
			if (!TrackingPatch.hasIgnored(item.node)) {
				this.mayAddTracking(item.node, item.type, item.exp, [item.key], item.optional, isDirectAccessCaptured(item))
			}
		}
	}

	/** Keep batching outside the label, including loops containing a labeled block. */
	private markEscapedLoops(label: ts.Identifier) {
		let target = ts.findAncestor(label, node => ts.isLabeledStatement(node) && node.label.text === label.text)
		if (!target) {
			return
		}

		for (let area: TrackingArea | null = this; area && VisitTree.isAncestorOf(target, area.node); area = area.parent) {
			if (ts.isIterationStatement(area.node, false)) {
				area.state.hasEscapingJump = true
			}
		}
	}

	/** Read eligibility can change after an assignment or suspension. */
	private canCaptureGet(): boolean {
		return this.capturer.shouldCapture('get') && !this.state.shouldIgnoreGetTracking()
	}

	/** Lifecycle functions can suppress writes to the current instance. */
	private canCaptureSet(node: ts.Expression): boolean {
		return this.capturer.shouldCapture('set') && !this.state.shouldIgnoreSetTracking(node)
	}

	/** Split ordinary accesses only after establishing that they can be captured. */
	private mayAddAccessTracking(rawNode: AccessNode, type: 'get' | 'set') {
		let allowed = type === 'get' ? this.canCaptureGet() : this.canCaptureSet(rawNode)
		if (allowed && ObservedChecker.getSelfObserved(rawNode)) {
			let {exp, key, optional} = transformContext.helper.access.getAccessParts(rawNode)
			this.capturer.captureKey(rawNode, type, exp, key, optional)
		}
	}

	/** Capture observed accesses or explicitly specified receiver dependencies. */
	private mayAddTracking(
		rawNode: ts.Expression,
		type: 'get' | 'set',
		exp: ts.Expression,
		keys: (string | number | ts.Expression)[],
		optional: boolean = false,
		trackSelf: boolean = false
	) {
		let allowed = type === 'get' ? this.canCaptureGet() : this.canCaptureSet(rawNode)
		if (!allowed) {
			return
		}

		let willTrack = trackSelf
			? ObservedChecker.getSelfObserved(rawNode)
			: ObservedChecker.getElementsObserved(exp)

		if (willTrack) {
			this.capturer.capture(rawNode, type, exp, keys, optional)
		}
	}
}
