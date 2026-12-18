import ts from 'typescript'
import {DeclarationScopeTree, InterpolationPosition, Packer, transformContext, VisitTree} from '../../core'
import {TrackingArea} from './area'
import {TrackingRange, TrackingRanges} from './ranges'
import {getTrackingTraversal, TrackingTraversal} from './traversal'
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

	/** Add a template-specific area type without allocating a map in ordinary files. */
	export function specifyType(node: ts.Node, additionalType: TrackingAreaTypeMask | 0) {
		let state = getTrackingTraversal()
		state.additionalTypes ??= new Map()
		state.additionalTypes.set(node, additionalType)
	}

	/** Start enclosing ranges before the node's own area. */
	export function enterNode(node: ts.Node): boolean {
		let state = getTrackingTraversal()
		let ranges = state.rangesByStart?.get(node)

		if (ranges) {
			for (let range of ranges) {
				TrackingAreaTree.createArea(range.areaType, node, range, state)
			}
		}

		let type = checkType(node, state)
		if (type) {
			TrackingAreaTree.createArea(type, node, null, state)
		}

		return !!type
	}

	/** Combine the node's own role with the role assigned by its parent and template. */
	function checkType(node: ts.Node, state: TrackingTraversal): TrackingAreaTypeMask | 0 {
		let type = ownType(node) | (state.additionalTypes?.get(node) ?? 0)
		if (node.parent) {
			type |= childType(node)
		}

		if (TrackingHelper.getFlowInterruptionType(node)) {
			type |= TrackingAreaTypeMask.FlowInterruption
		}

		return type
	}

	/** Classify only the syntax kinds that establish tracking areas. */
	function ownType(node: ts.Node) {
		switch (node.kind) {
			case ts.SyntaxKind.SourceFile:
				return TrackingAreaTypeMask.SourceFile

			case ts.SyntaxKind.ClassDeclaration:
			case ts.SyntaxKind.ClassExpression:
				return TrackingAreaTypeMask.Class

			case ts.SyntaxKind.SetAccessor:
				return TrackingAreaTypeMask.FunctionLike

			case ts.SyntaxKind.MethodDeclaration:
			case ts.SyntaxKind.MethodSignature:
			case ts.SyntaxKind.FunctionDeclaration:
			case ts.SyntaxKind.FunctionExpression:
			case ts.SyntaxKind.GetAccessor:
			case ts.SyntaxKind.Constructor:
			case ts.SyntaxKind.ArrowFunction:
				if (transformContext.helper.isInstantlyRunFunction(node as ts.FunctionLikeDeclaration)
					|| TrackingPatch.isForceInstantlyRun(node)
				) {
					return TrackingAreaTypeMask.FunctionLike | TrackingAreaTypeMask.InstantlyRunFunction
				}
				return TrackingAreaTypeMask.FunctionLike

			case ts.SyntaxKind.IfStatement:
			case ts.SyntaxKind.ConditionalExpression:
				return TrackingAreaTypeMask.Conditional

			case ts.SyntaxKind.BinaryExpression:
				return isShortCircuit((node as ts.BinaryExpression).operatorToken.kind) ? TrackingAreaTypeMask.Conditional : 0

			case ts.SyntaxKind.SwitchStatement:
				return TrackingAreaTypeMask.Switch

			case ts.SyntaxKind.CaseClause:
			case ts.SyntaxKind.DefaultClause:
				return TrackingAreaTypeMask.CaseDefault

			case ts.SyntaxKind.ForOfStatement:
			case ts.SyntaxKind.ForInStatement:
			case ts.SyntaxKind.ForStatement:
			case ts.SyntaxKind.WhileStatement:
			case ts.SyntaxKind.DoStatement:
				return TrackingAreaTypeMask.Iteration
		}

		return 0
	}

	/** These operators evaluate the right operand conditionally. */
	function isShortCircuit(kind: ts.SyntaxKind) {
		return kind === ts.SyntaxKind.AmpersandAmpersandToken
			|| kind === ts.SyntaxKind.BarBarToken
			|| kind === ts.SyntaxKind.QuestionQuestionToken
	}

	/** A child can have a separate execution boundary from its enclosing expression. */
	function childType(node: ts.Node) {
		switch (node.parent.kind) {
			case ts.SyntaxKind.IfStatement: {
				let parent = node.parent as ts.IfStatement
				if (node === parent.expression) {
					return TrackingAreaTypeMask.ConditionalCondition
				}
				else if (node === parent.thenStatement || node === parent.elseStatement) {
					return TrackingAreaTypeMask.ConditionalContent
				}
				break
			}

			case ts.SyntaxKind.ConditionalExpression: {
				let parent = node.parent as ts.ConditionalExpression
				if (node === parent.condition) {
					return TrackingAreaTypeMask.ConditionalCondition
				}
				else if (node === parent.whenTrue || node === parent.whenFalse) {
					return TrackingAreaTypeMask.ConditionalContent
				}
				break
			}

			case ts.SyntaxKind.BinaryExpression: {
				let parent = node.parent as ts.BinaryExpression
				if (isShortCircuit(parent.operatorToken.kind)
					|| parent.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandEqualsToken
					|| parent.operatorToken.kind === ts.SyntaxKind.BarBarEqualsToken
					|| parent.operatorToken.kind === ts.SyntaxKind.QuestionQuestionEqualsToken
				) {
					if (node === parent.left && parent.operatorToken.kind < ts.SyntaxKind.FirstAssignment) {
						return TrackingAreaTypeMask.ConditionalCondition
					}
					else if (node === parent.right) {
						return TrackingAreaTypeMask.ConditionalContent
					}
				}
				break
			}

			case ts.SyntaxKind.ForStatement: {
				let parent = node.parent as ts.ForStatement
				if (node === parent.initializer) {
					return TrackingAreaTypeMask.IterationInitializer
				}
				else if (node === parent.condition) {
					return TrackingAreaTypeMask.IterationCondition
				}
				else if (node === parent.incrementor) {
					return TrackingAreaTypeMask.IterationIncreasement
				}
				else if (node === parent.statement) {
					return TrackingAreaTypeMask.IterationContent
				}
				break
			}

			case ts.SyntaxKind.ForOfStatement:
			case ts.SyntaxKind.ForInStatement: {
				let parent = node.parent as ts.ForOfStatement | ts.ForInStatement
				if (node === parent.initializer) {
					return TrackingAreaTypeMask.IterationInitializer
				}
				else if (node === parent.expression) {
					return TrackingAreaTypeMask.IterationExpression
				}
				else if (node === parent.statement) {
					return TrackingAreaTypeMask.IterationContent
				}
				break
			}

			case ts.SyntaxKind.WhileStatement:
			case ts.SyntaxKind.DoStatement: {
				let parent = node.parent as ts.WhileStatement | ts.DoStatement
				if (node === parent.expression) {
					return TrackingAreaTypeMask.IterationExpression
				}
				else if (node === parent.statement) {
					return TrackingAreaTypeMask.IterationContent
				}
				break
			}

			case ts.SyntaxKind.SwitchStatement: {
				let parent = node.parent as ts.SwitchStatement
				if (node === parent.expression) {
					return TrackingAreaTypeMask.SwitchCondition
				}
				break
			}

			case ts.SyntaxKind.CaseClause: {
				let parent = node.parent as ts.CaseClause
				if (node === parent.expression) {
					return TrackingAreaTypeMask.CaseCondition
				}
				break
			}

			case ts.SyntaxKind.TemplateSpan: {
				let parent = node.parent as ts.TemplateSpan
				if (node === parent.expression) {
					return TrackingAreaTypeMask.TemplateExpression
				}
				break
			}

			case ts.SyntaxKind.CallExpression:
				if (ts.isCallChain(node.parent) && !ts.isSpreadElement(node)
					&& node.parent.arguments.includes(node as ts.Expression)
				) {
					return TrackingAreaTypeMask.ConditionalContent
				}
				break

			case ts.SyntaxKind.SpreadElement:
				if (ts.isCallChain(node.parent.parent) && (node.parent as ts.SpreadElement).expression === node) {
					return TrackingAreaTypeMask.ConditionalContent
				}
				break

			case ts.SyntaxKind.ElementAccessExpression:
				if (ts.isElementAccessChain(node.parent) && node.parent.argumentExpression === node) {
					return TrackingAreaTypeMask.ConditionalContent
				}
				break
		}

		return 0
	}

	/** Enter an area with the current area as its parent. */
	export function createArea(
		type: TrackingAreaTypeMask,
		node: ts.Node,
		range: TrackingRange | null = null,
		state = getTrackingTraversal()
	): TrackingArea {
		let area = new TrackingArea(type, node, state.current, range)
		state.areas.add(node, area)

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

		state.current = area
		return area
	}

	/** Close the node first, then every enclosing range that ends here. */
	export function leaveNode(node: ts.Node, hasOwnArea: boolean) {
		let state = getTrackingTraversal()
		let custom = state.customCaptured && TrackingPatch.getCustomTrackingItemsByNode(node, state.customCaptured)

		state.current?.visitNode(node, custom)

		if (hasOwnArea) {
			pop(state)
		}

		while (state.current?.range?.endNode === node) {
			pop(state)
		}
	}

	/** Finalize the current area and return to its parent. */
	function pop(state: TrackingTraversal) {
		let current = state.current!
		current.beforeExit()
		state.current = current.parent
	}

	/** Returns whether area with type may run or not run. */
	export function mayRunOrNot(type: TrackingAreaTypeMask): boolean {
		return (type & (
			TrackingAreaTypeMask.ConditionalContent
			| TrackingAreaTypeMask.IterationIncreasement
			| TrackingAreaTypeMask.IterationContent
			| TrackingAreaTypeMask.CaseDefaultContent
			| TrackingAreaTypeMask.CaseCondition
			| TrackingAreaTypeMask.InstantlyRunFunction
		)) > 0
	}

	/** Get area by node. */
	export function get(node: ts.Node): TrackingArea | undefined {
		let areas = getTrackingTraversal().areas.get(node)
		return areas?.at(-1)
	}

	/** Walk accepted children in source order before their parent. */
	export function walkInwardChildFirst(area: TrackingArea, filter?: (area: TrackingArea) => boolean) {
		return walkInward(area, true, filter)
	}

	/** Walk each accepted area before its children. */
	export function walkInwardSelfFirst(area: TrackingArea, filter?: (area: TrackingArea) => boolean) {
		return walkInward(area, false, filter)
	}

	/** Resume each parent at its next child without a generator frame per nesting level. */
	function* walkInward(root: TrackingArea, childFirst: boolean, filter?: (area: TrackingArea) => boolean) {
		let path = [root]
		let positions = [-1]

		while (path.length) {
			let depth = path.length - 1
			let area = path[depth]

			if (positions[depth] < 0) {
				if (filter && !filter(area)) {
					path.pop()
					positions.pop()
					continue
				}

				positions[depth] = 0
				
				if (!childFirst) {
					yield area
				}
			}

			if (positions[depth] < area.children.length) {
				path.push(area.children[positions[depth]++])
				positions.push(-1)
			}
			else {
				path.pop()
				positions.pop()
				if (childFirst) {
					yield area
				}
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
			| TrackingAreaTypeMask.CaseCondition
			| TrackingAreaTypeMask.CaseDefaultContent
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
