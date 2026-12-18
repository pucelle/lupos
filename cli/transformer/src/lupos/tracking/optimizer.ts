import ts from 'typescript'
import {InterpolationPosition, Modifier, transformContext} from '../../core'
import {TrackingArea} from './area'
import {TrackingAreaTree, TrackingAreaTypeMask} from './area-tree'
import {CapturedHashMap} from './captured-hashing'
import type {CapturedItem} from './capturer'
import {TrackingPatch} from './patch'


/**
 * 0. Should find a way to hash access expression.
 * 1. If parent area has a captured, child areas should eliminate it.
 * 2. If all conditional areas have same captured, move it higher.
 * 3. Try to move captured from iteration area higher.
 * 4. If previous captured has a captured, should eliminate it from following captured.
 */
export namespace Optimizer {

	/** 
	 * Optimize each area before it will exit.
	 * All child areas must have been optimized.
	 */
	export function optimize(area: TrackingArea) {

		// Repeated expressions and the body must notify again on each resumption.
		if (area.parent?.state.isSuspendingIteration && area.state.isRepeatedIterationPart) {
			return
		}

		// `return a.b` -> `track(a.b); return ...`
		if (area.type & TrackingAreaTypeMask.FlowInterruption) {
			moveFlowInterruptionCapturedOutward(area)
		}

		// `if (...) {a.b} else {a.b}` -> `track(a.b); if ...`
		if (area.type & TrackingAreaTypeMask.Conditional) {
			mergeConditionalContentCapturedBranches(area)
		}

		// `if (a.b) ...`-> `track(a.b); if ...`
		if (area.type & TrackingAreaTypeMask.ConditionalCondition
			|| area.type & TrackingAreaTypeMask.SwitchCondition
		) {
			moveAnyConditionCapturedOutward(area)
		}

		// `if (a.b && a.c) {a.c}` -> Remove `track(a.c)` from content.`
		if (area.type & TrackingAreaTypeMask.ConditionalContent) {
			eliminateRepetitiveFromContentByCondition(area)
		}

		// A later case label may never be evaluated.
		if (area.type & TrackingAreaTypeMask.Switch) {
			mergeCaseContentCapturedBranches(area)
		}

		// `for(let c = a.b;)` -> `track(a.b); for ...`.
		if (area.type & TrackingAreaTypeMask.IterationInitializer) {
			moveIterationInitializerCapturedOutward(area)
		}

		// Only the iterable and the first precondition are guaranteed to run.
		if (area.type & (TrackingAreaTypeMask.IterationCondition | TrackingAreaTypeMask.IterationExpression)
			&& !ts.isDoStatement(area.parent!.node)
		) {
			area.capturer.operator.safelyMoveCapturedOutwardTo(area.parent!.parent!.capturer)
		}

		// Eliminate repetitive.
		// `track(a.b); if (...) {track(a.b)}` -> `track(a.b); if (...) {}`
		if (area.type & TrackingAreaTypeMask.FunctionLike) {
			eliminateRepetitiveCapturedRecursively(area)
		}

		// Eliminate private and don't have both get and set capture types.
		// `class {private prop}`, has only `prop` getting, or only setting -> remove it.
		if (area.type & TrackingAreaTypeMask.Class) {
			eliminatePrivateUniqueTrackingType(area)
		}
	}


	/** 
	 * Move flow interruption captured outward.
	 * `return a.b` -> `track(a.b); return ...`
	 */
	function moveFlowInterruptionCapturedOutward(area: TrackingArea) {
		if (!area.capturer.hasCaptured()) {
			return
		}

		// Can't across conditional content.
		if (TrackingAreaTree.mayRunOrNot(area.type)) {
			return
		}

		// parent of flow interruption.
		let targetArea = area.parent!

		area.capturer.operator.safelyMoveCapturedOutwardTo(targetArea.capturer)
	}


	/** 
	 * Move condition of conditional or switch captured outward.
	 * `if (a.b) ...`-> `track(a.b); if ...`
	 * `switch (a.b) ...`-> `track(a.b); switch ...`
	 */
	function moveAnyConditionCapturedOutward(area: TrackingArea) {
		if (!area.capturer.hasCaptured()) {
			return
		}

		// `a && b && c`, ancestor's types of `a`:
		// ConditionalCondition =>
		// Conditional & ConditionalCondition =>
		// Conditional

		// Look for the end of `ConditionalCondition` chain.
		let conditionArea = area
		while (conditionArea.parent!.type & TrackingAreaTypeMask.ConditionalCondition) {
			conditionArea = conditionArea.parent!
		}

		let conditionalArea = conditionArea.parent!

		// Parent of conditional or switch.
		let targetArea = conditionalArea.parent!

		// A generated template conditional owns both its condition and branch content.
		if (conditionalArea.range && conditionalArea.type & TrackingAreaTypeMask.Conditional) {
			targetArea = conditionalArea
		}

		// Can't across `ConditionalContent`, so move to Conditional.
		else if (conditionalArea.type & TrackingAreaTypeMask.ConditionalContent) {
			targetArea = conditionalArea
		}

		area.capturer.operator.safelyMoveCapturedOutwardTo(targetArea.capturer)
	}


	/** 
	 * Eliminate capture from conditional contents,
	 * when repetitive with binary and right part.
	 * `if (a.b && a.c) {a.c}` -> Remove `track(a.c)` from content.
	 */
	function eliminateRepetitiveFromContentByCondition(area: TrackingArea) {
		let conditional = area.parent!
		let condition = conditional.children.find(s => s.type & TrackingAreaTypeMask.ConditionalCondition)
		let content = area

		// Without a tracked condition the enclosing function already covers this pass.
		if (!condition?.capturer.active) {
			return
		}
	
		let node = conditional.node
		let outcome: boolean
		if (ts.isIfStatement(node)) {
			outcome = node.thenStatement === content.node
		}
		else if (ts.isConditionalExpression(node)) {
			outcome = node.whenTrue === content.node
		}
		else if (ts.isBinaryExpression(node) && node.operatorToken.kind !== ts.SyntaxKind.QuestionQuestionToken) {
			outcome = node.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken
		}
		else {
			return
		}

		let parts = [...walkForMustRunParts(condition, outcome)]
		let guaranteed = CapturedHashMap.fromCapturersUnion(parts.map(part => part.capturer))
		content.capturer.operator.eliminateRepetitiveRecursively(guaranteed)
	}

	/** A true conjunction and a false disjunction both require their right operand. */
	function *walkForMustRunParts(area: TrackingArea, outcome: boolean): Iterable<TrackingArea> {
		yield area

		let node = area.node
		while (ts.isParenthesizedExpression(node)
			|| ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken
		) {
			if (ts.isPrefixUnaryExpression(node)) {
				outcome = !outcome
				node = node.operand
			}
			else {
				node = node.expression
			}
		}

		if (node !== area.node) {
			let nested = area.children.find(child => child.node === node)
			if (nested) {
				yield* walkForMustRunParts(nested, outcome)
			}
		}
		else if (ts.isBinaryExpression(node)
			&& node.operatorToken.kind === (outcome ? ts.SyntaxKind.AmpersandAmpersandToken : ts.SyntaxKind.BarBarToken)
		) {
			for (let child of area.children) {
				if (child.node === node.left || child.node === node.right) {
					yield* walkForMustRunParts(child, outcome)
				}
			}
		}
	}


	/** 
	 * Merge all branches captured and move outward.
	 * `if (...) {a.b} else {a.b}` -> `track(a.b); if ...`
	 */
	function mergeConditionalContentCapturedBranches(area: TrackingArea) {
		let contentChildren = area.children.filter(child => {
			return child.type & TrackingAreaTypeMask.ConditionalContent
		})

		// Must have both two branches, and each have some captured.
		let canMerge = contentChildren.length >= 2 && contentChildren.every(child => child.capturer.hasCaptured())
		if (!canMerge) {
			return
		}

		let capturers = contentChildren.map(c => c.capturer)
		if (capturers.length === 0) {
			return
		}

		let sharedMap = CapturedHashMap.fromCapturersIntersection(capturers)
		
		// parent of conditional or switch.
		let targetArea = area.parent!

		// Can't across `ConditionalContent`, move to Conditional.
		if (area.type & TrackingAreaTypeMask.ConditionalContent) {
			targetArea = area
		}

		contentChildren[0].capturer.operator.safelyMoveCapturedItemsOutwardTo(sharedMap.items(), targetArea.capturer)
	}


	/** 
	 * Merge all case content captured and move outward.
	 * `case xxx: a.b; case xxx: a.b` -> `track(a.b); ...`
	 */
	function mergeCaseContentCapturedBranches(area: TrackingArea) {
		let clauses = (area.node as ts.SwitchStatement).caseBlock.clauses

		// Without default there is an implicit empty branch. Empty clauses can also exit directly.
		if (!clauses.some(ts.isDefaultClause) || clauses.some(clause => clause.statements.length === 0)) {
			return
		}

		let caseContentChildren = area.children.map(child => child.children).flat().filter(child => {
			return child.type & TrackingAreaTypeMask.CaseDefaultContent
		})

		let capturers = caseContentChildren.map(c => c.capturer)
		if (capturers.length === 0) {
			return
		}

		let sharedMap = CapturedHashMap.fromCapturersIntersection(capturers)

		let targetArea = area.parent!
		caseContentChildren[0].capturer.operator.safelyMoveCapturedItemsOutwardTo(sharedMap.items(), targetArea.capturer)
	}


	/** 
	 * Move whole content of iteration initializer outward.
	 * `for(let c = a.b;)` -> `track(a.b); for ...`.
	 */
	function moveIterationInitializerCapturedOutward(area: TrackingArea) {
		if (!area.capturer.hasCaptured()) {
			return
		}

		let toPosition = TrackingAreaTree.findClosestPositionToAddStatements(
			area.node,
			InterpolationPosition.Before,
			area,
			false
		)

		Modifier.moveOnce(area.node, toPosition.toNode)
		area.capturer.operator.safelyMoveCapturedOutwardTo(toPosition.area.capturer)
	}


	/** 
	 * Eliminate repetitive captured items that repeat itself or with it's descendants.
	 * `track(a.b); if (...) {track(a.b)}` -> `track(a.b); if (...) {}`
	 */
	function eliminateRepetitiveCapturedRecursively(area: TrackingArea) {
		area.capturer.operator.eliminateRepetitiveRecursively(new CapturedHashMap())
	}


	/** 
	 * Eliminate private and don't have both get and set capture types.
	 * `class {private prop}`, has only `prop` getting, or only setting -> remove it.
	 */
	function eliminatePrivateUniqueTrackingType(area: TrackingArea) {
		enum TypeMask {
			Get = 1,
			Set = 2,
		}

		let classNode = area.node as ts.ClassLikeDeclaration
		if (!classNode.members.some(member => ts.canHaveModifiers(member)
			&& ts.getModifiers(member)?.some(modifier => modifier.kind === ts.SyntaxKind.PrivateKeyword)
		)) {
			return
		}

		let keyMap: Map<string, {nodes: ts.Node[], typeMask: TypeMask | 0}> = new Map()

		for (let item of area.capturer.walkCapturedRecursively()) {
			if (!TrackingPatch.hasIgnored(item.node)) {
				collect(item)
			}
		}

		for (let item of TrackingPatch.getClassTrackingItems(classNode) ?? []) {
			collect(item)
		}

		/** Accumulate reads and writes without copying each class's captured subtree. */
		function collect(capturedItem: CapturedItem) {
			let privateItem = area.capturer.operator.getPrivatePropertyCaptured(capturedItem, classNode)
			if (!privateItem) {
				return
			}

			let {key, node, type} = privateItem
			let item = keyMap.get(key)
			if (!item) {
				item = {
					nodes: [],
					typeMask: 0,
				}

				keyMap.set(key, item)
			}

			item.nodes.push(node)
			item.typeMask |= (type === 'get' ? TypeMask.Get : TypeMask.Set)
		}

		// Visit all private computed, treat it as set type.
		for (let member of classNode.members) {
			if (!ts.isGetAccessorDeclaration(member)) {
				continue
			}

			let name = transformContext.helper.getText(member.name)
			let nameMapItem = keyMap.get(name)
			if (!nameMapItem) {
				continue
			}

			let decorators = transformContext.helper.deco.getDecorators(member)
			let computed = decorators.find(deco => transformContext.helper.deco.getName(deco) === 'computed')
			if (!computed) {
				continue
			}

			nameMapItem.typeMask |= TypeMask.Set
		}


		// Generate nodes that should be removed.
		let removeNodes: Set<ts.Node> = new Set()

		for (let {nodes, typeMask} of keyMap.values()) {
			if (typeMask === (TypeMask.Get | TypeMask.Set)) {
				continue
			}

			for (let node of nodes) {
				removeNodes.add(node)
			}
		}

		if (removeNodes.size) {
			area.capturer.operator.removeAccessCapturedRecursively(removeNodes)
		}
	}
}
