import ts from 'typescript'
import {DeclarationScopeTree, InterpolationPosition, Packer, transformContext, VisitTree} from '../../core'
import {TrackingArea} from './area'
import {TrackingRange, TrackingRanges} from './ranges'
import {ListMap} from '../../lupos-ts-module'
import {TrackingPatch} from './patch'
import {TrackingHelper} from './helper'


export enum TrackingAreaTypeMask {

	/** Source file. */
	SourceFile = 2 ** 0,

	/** Class range. */
	Class = 2 ** 1,

	/** 
	 * Function.
	 * Normally help to process parameters.
	 * or for ArrowFunction has no block-type body exist.
	 */
	FunctionLike = 2 ** 2,

	/** Function, but it should instantly run. */
	InstantlyRunFunction = 2 ** 3,

	/** `if {...}`, or binary expressions like `a && b`, `a || b`, `a ?? b`. */
	Conditional = 2 ** 4,

	/** 
	 * Condition of  `if (...)`,
	 * or left part of binary expressions like `a && b`, `a || b`, `a ?? b`.
	 */
	ConditionalCondition = 2 ** 5,

	/** 
	 * Content of `if`, `else`,
	 * or right part of binary expressions like `a && b`, `a || b`, `a ?? b`.
	 */
	ConditionalContent = 2 ** 6,

	/** `switch`. */
	Switch = 2 ** 7,

	/** Condition of `switch ...`. */
	SwitchCondition = 2 ** 8,

	/** `case` or `default`. */
	CaseDefault = 2 ** 9,

	/** Condition of `case ...`. */
	CaseCondition = 2 ** 10,

	/** Content of `case xxx ...`, `default ...`. */
	CaseDefaultContent = 2 ** 11,

	/** 
	 * Like content of `case xxx: ...`, `default ...`,
	 * or a specified range to contain partial of a template literal.
	 * An area with `Range` must have `rangeStartNode` and `rangeEndNode` nodes.
	 * And `node` is the container node contains both `rangeStartNode` and `rangeEndNode` nodes.
	 */
	Range = 2 ** 12,

	/** Process For iteration initializer, condition, incrementor. */
	Iteration = 2 ** 13,

	/** `for (let...)` */
	IterationInitializer = 2 ** 14,

	/** `while (...)`, `for (; ...; )` */
	IterationCondition = 2 ** 15,

	/** `for (; ; ...)` */
	IterationIncreasement = 2 ** 16,

	/** `for (let xxx of ...)` */
	IterationExpression = 2 ** 17,

	/** 
	 * `while () ...`, `for () ...`, May run for none, 1 time, multiple times.
	 * Content itself can be a block, or a normal expression.
	 */
	IterationContent = 2 ** 18,

	/** 
	 * `return`, `break`, `continue`, `yield `, `await`, and with content.
	 * () => content, content also have this flag.
	 */
	FlowInterruption = 2 ** 19,

	/** Be the expression of template span. */
	TemplateExpression = 2 ** 20,

	/** A template body invoked by <lu:for>, which has its own tracking area. */
	TemplateFor = 2 ** 21,
}

/** Tracking area and node position. */
export interface TrackingAreaTargetPosition{
	area: TrackingArea
	toNode: ts.Node
	position: InterpolationPosition
}


export namespace TrackingAreaTree {

	let stack: (TrackingArea | null)[] = []
	
	export let current: TrackingArea | null = null

	/** Visit index -> area list. */
	const AreaMap: ListMap<ts.Node, TrackingArea> = new ListMap()

	/** Visit index -> area list. */
	const SpecifiedAdditionalAreaType: Map<ts.Node, 0 | TrackingAreaTypeMask> = new Map()


	/** Initialize before visiting a new source file. */
	export function init() {
		stack = []
		current = null
		AreaMap.clear()
		SpecifiedAdditionalAreaType.clear()
	}

	/** Specifies additional type for a node. */
	export function specifyType(node: ts.Node, additionalType: TrackingAreaTypeMask | 0) {
		SpecifiedAdditionalAreaType.set(node, additionalType)
	}


	/** Check tracking area type of a node. */
	export function checkType(node: ts.Node): TrackingAreaTypeMask | 0 {
		let parent = node.parent
		let type = 0

		// Source file
		if (ts.isSourceFile(node)) {
			type |= TrackingAreaTypeMask.SourceFile
		}

		// Class
		else if (ts.isClassLike(node)) {
			type |= TrackingAreaTypeMask.Class
		}

		// Function like
		else if (transformContext.helper.isFunctionLike(node)) {
			type |= TrackingAreaTypeMask.FunctionLike

			if (transformContext.helper.isInstantlyRunFunction(node) || TrackingPatch.isForceInstantlyRun(node)) {
				type |= TrackingAreaTypeMask.InstantlyRunFunction
			}
		}

		// For `if...else if...`
		else if (ts.isIfStatement(node)) {
			type |= TrackingAreaTypeMask.Conditional
		}

		// `a ? b : c`
		else if (ts.isConditionalExpression(node)) {
			type |= TrackingAreaTypeMask.Conditional
		}

		//  `a && b`, `a || b`, `a ?? b`
		else if (ts.isBinaryExpression(node)
			&& (
				node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
				|| node.operatorToken.kind === ts.SyntaxKind.BarBarToken
				|| node.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken
			)
		) {
			type |= TrackingAreaTypeMask.Conditional
		}

		// `switch(...) {...}`
		else if (ts.isSwitchStatement(node)) {
			type |= TrackingAreaTypeMask.Switch
		}

		// `case ...`, `default ...`.
		else if (ts.isCaseOrDefaultClause(node)) {
			type |= TrackingAreaTypeMask.CaseDefault
		}

		// Iteration
		else if (ts.isForOfStatement(node)
			|| ts.isForInStatement(node)
			|| ts.isForStatement(node)
			|| ts.isWhileStatement(node)
			|| ts.isDoStatement(node)
		) {
			type |= TrackingAreaTypeMask.Iteration
		}

		// Flow stop, and has content.
		// `break` and `continue` contains no expressions, so should not be a area type.
		// Or default-returned content of arrow function `() => content`
		if (TrackingHelper.getFlowInterruptionType(node) > 0) {
			type |= TrackingAreaTypeMask.FlowInterruption
		}


		if (!parent) {
			return type
		}

		// `if (...) ...`
		if (ts.isIfStatement(parent)) {
			if (node === parent.expression) {
				type |= TrackingAreaTypeMask.ConditionalCondition
			}
			else if (node === parent.thenStatement || node === parent.elseStatement) {
				type |= TrackingAreaTypeMask.ConditionalContent
			}
		}

		// `a ? b : c`
		else if (ts.isConditionalExpression(parent)) {
			if (node === parent.condition) {
				type |= TrackingAreaTypeMask.ConditionalCondition
			}
			else if (node === parent.whenTrue || node === parent.whenFalse) {
				type |= TrackingAreaTypeMask.ConditionalContent
			}
		}

		// `a && b`, `a || b`, `a ?? b`.
		else if (ts.isBinaryExpression(parent)) {
			if ((parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
				|| parent.operatorToken.kind === ts.SyntaxKind.BarBarToken
				|| parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)
			) {
				if (node === parent.left) {
					type |= TrackingAreaTypeMask.ConditionalCondition
				}
				else if (node === parent.right) {
					type |= TrackingAreaTypeMask.ConditionalContent
				}
			}
		}

		// `for (;;) ...`
		else if (ts.isForStatement(parent)) {
			if (node === parent.initializer) {
				type |= TrackingAreaTypeMask.IterationInitializer
			}
			else if (node === parent.condition) {
				type |= TrackingAreaTypeMask.IterationCondition
			}
			else if (node === parent.incrementor) {
				type |= TrackingAreaTypeMask.IterationIncreasement
			}
			else if (node === parent.statement) {
				type |= TrackingAreaTypeMask.IterationContent
			}
		}

		// `for ... in`, `for ... of`
		else if (ts.isForOfStatement(parent)
			|| ts.isForInStatement(parent)
		) {
			if (node === parent.initializer) {
				type |= TrackingAreaTypeMask.IterationInitializer
			}
			else if (node === parent.expression) {
				type |= TrackingAreaTypeMask.IterationExpression
			}
			else if (node === parent.statement) {
				type |= TrackingAreaTypeMask.IterationContent
			}
		}

		// `while ...`, `do ...`
		else if (ts.isWhileStatement(parent)
			|| ts.isDoStatement(parent)
		) {
			if (node === parent.expression) {
				type |= TrackingAreaTypeMask.IterationExpression
			}
			else if (node === parent.statement) {
				type |= TrackingAreaTypeMask.IterationContent
			}
		}

		// `switch (...) ...`
		else if (ts.isSwitchStatement(parent)) {
			if (node === parent.expression) {
				type |= TrackingAreaTypeMask.SwitchCondition
			}
		}

		// `case (...) ...`
		else if (ts.isCaseClause(parent)) {
			if (node === parent.expression) {
				type |= TrackingAreaTypeMask.CaseCondition
			}
		}

		// `${...}`
		else if (ts.isTemplateSpan(parent)) {
			if (node === parent.expression) {
				type |= TrackingAreaTypeMask.TemplateExpression
			}
		}

		// Optional chains arguments or parameters like:
		// `a?.b[c]`
		// `a?.b(c)`
		// `a?.b(...c)`
		if (ts.isCallChain(parent)
				&& parent.arguments.includes(node as ts.Expression)
				&& !ts.isSpreadElement(node)
			|| ts.isSpreadElement(parent)
				&& ts.isCallChain(parent.parent)
				&& parent.expression === node
			|| ts.isElementAccessChain(parent)
				&& parent.argumentExpression === node
		) {
			type |= TrackingAreaTypeMask.ConditionalContent
		}

		// Add specified type.
		type |= (SpecifiedAdditionalAreaType.get(node) || 0)

		return type
	}

	/** Create an area from node and push to stack. */
	export function createArea(type: TrackingAreaTypeMask, node: ts.Node, range: TrackingRange | null = null): TrackingArea {
		let area = new TrackingArea(type, node, current, range)

		AreaMap.add(node, area)
		stack.push(current)

		if (range) {
			TrackingRanges.setAreaByRangeId(range.id, area)
		}

		// Child `case/default` statements start a content range.
		if (ts.isCaseOrDefaultClause(node)) {
			let statements = node.statements
			if (statements.length > 0) {
				TrackingRanges.markRange(
					node,
					statements[0],
					statements[statements.length - 1],
					TrackingAreaTypeMask.CaseDefaultContent
				)
			}
		}

		return current = area
	}

	/** Pop area. */
	export function pop() {
		current!.beforeExit()
		current = stack.pop()!
	}

	/** 
	 * Visit area node and each descendant node within current area.
	 * Recently all child areas have been visited.
	 */
	export function visitNode(node: ts.Node) {
		if (current) {
			current.visitNode(node)
		}
	}



	/** Returns whether area with type may run or not run. */
	export function mayRunOrNot(type: TrackingAreaTypeMask): boolean {
		return (type & (
			TrackingAreaTypeMask.ConditionalContent
			| TrackingAreaTypeMask.IterationIncreasement
			| TrackingAreaTypeMask.IterationContent
			| TrackingAreaTypeMask.CaseDefaultContent
		)) > 0
	}

	/** Get area by node. */
	export function get(node: ts.Node): TrackingArea | undefined {
		let areas = AreaMap.get(node)
		return areas?.at(-1)
	}

	/** Find closest area contains or equals node. */
	export function findClosest(node: ts.Node, test?: (area: TrackingArea) => boolean): TrackingArea | undefined {
		let areas = AreaMap.get(node)

		while (!areas) {
			node = node.parent!
			areas = AreaMap.get(node)

			if (areas && test) {
				areas = areas.filter(test)

				if (areas.length === 0) {
					areas = undefined
				}
			}
		}

		return areas?.at(-1)
	}

	/** 
	 * Walk area itself and descendants.
	 * Always walk descendants before self.
	 */
	export function* walkInwardChildFirst(area: TrackingArea, filter?: (area: TrackingArea) => boolean): Iterable<TrackingArea> {
		if (!filter || filter(area)) {
			for (let child of area.children) {
				yield* walkInwardChildFirst(child, filter)
			}
	
			yield area
		}
	}

	/** 
	 * Walk area itself and descendants.
	 * Always walk descendants after self.
	 */
	export function* walkInwardSelfFirst(area: TrackingArea, filter?: (area: TrackingArea) => boolean): Iterable<TrackingArea> {
		if (!filter || filter(area)) {
			yield area
		
			for (let child of area.children) {
				yield* walkInwardSelfFirst(child, filter)
			}
		}
	}


	/** 
	 * Find an ancestral index and area, which can add statements to before it.
	 * If current position can add statements, return current position.
	 * Must before current position, and must not cross any conditional or iteration area.
	 * 
	 * If `withinFunction` is true, means we need a position for adding tracking codes.
	 * So can't cross function edge, can should look forward from function parameter to body.
	 * Normally tracking capturing logic can correctly redirect from parameter to body,
	 * here just to make sure crossing function edge would never happen.
	 */
	export function findClosestPositionToAddStatements(
		fromNode: ts.Node,
		fromPosition: InterpolationPosition,
		fromArea: TrackingArea,
		withinFunction: boolean
	): TrackingAreaTargetPosition {
		let area = fromArea
		let toNode = fromNode
		let position = fromPosition

		while (true) {

			// Can put statements, insert into it.
			// or can extend from `if()...` to `if(){...}`, insert before node.
			if (Packer.canPutStatements(toNode)
				|| Packer.canExtendToPutStatements(toNode)
			) {
				break
			}

			// `{...}`, insert before `toNode`.
			if (Packer.canPutStatements(toNode.parent)) {

				// Use area of `toNode.parent`.
				if (toNode === area.node) {
					area = area.parent!
				}
				break
			}

			// Touch the edge of area, try find a inner place to insert,
			// or enter parent area.
			if (toNode === area.node) {

				// Insert to function body, normally searching from parameter.
				if (withinFunction && area.type & TrackingAreaTypeMask.FunctionLike) {
					let fnBody = (area.node as ts.FunctionLikeDeclaration).body!
					if (fnBody) {
						toNode = fnBody

						if (ts.isBlock(fnBody)) {
							position = InterpolationPosition.Prepend
						}
						else {
							position = InterpolationPosition.Before
						}
						break
					}
				}
				
				// Can't cross these types of areas, will stay at the inner start of them.
				if (preventsMovingCapturedOutward(area)) {
					break
				}

				let parentArea = area.parent!

				// If new area is if or for range, stay at it's start.
				if (parentArea.range && preventsMovingCapturedOutward(parentArea)) {

					// The target are not accept tracking codes, stay at current position.
					if (!canMoveCapturedToRangeStart(toNode, parentArea.range.startNode)) {
						break
					}

					area = parentArea
					toNode = parentArea.range.startNode
					position = InterpolationPosition.Before
					break
				}

				area = parentArea
			}

			toNode = toNode.parent
			position = InterpolationPosition.Before
		}

		// A template span is only a syntax wrapper and will be replaced by template compiling.
		// Insert before its outputted expression, so tracking doesn't replace the value
		// of an expression when the original position was after the wrapper.
		if (ts.isTemplateSpan(toNode)) {
			toNode = toNode.expression
			position = InterpolationPosition.Before
		}

		return {
			area,
			toNode,
			position,
		}
	}

	/** Whether captured expressions must stay inside an area and can't cross it's edges. */
	function preventsMovingCapturedOutward(area: TrackingArea): boolean {
		let preventedByType = area.type & (
			TrackingAreaTypeMask.ConditionalContent
			| TrackingAreaTypeMask.IterationCondition
			| TrackingAreaTypeMask.IterationIncreasement
			| TrackingAreaTypeMask.IterationExpression
			| TrackingAreaTypeMask.IterationContent
			| TrackingAreaTypeMask.TemplateFor
		)

		return preventedByType > 0
	}

	/** Whether captured expressions can move to the first node of a tracking range. */
	function canMoveCapturedToRangeStart(fromNode: ts.Node, startNode: ts.Node): boolean {
		if (!ts.isTemplateSpan(startNode)
			|| VisitTree.isContains(startNode, fromNode)
		) {
			return true
		}

		// If the template slot contains static content and later transferred.
		return !TrackingPatch.hasIgnored(startNode.expression)
			&& !DeclarationScopeTree.testTransferable(startNode.expression)
	}
}
