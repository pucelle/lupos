import {defineSessionState, InterpolationContentType, Interpolator, Modifier, Packer, VisitTree, DeclarationScopeTree, InterpolationPosition, transformContext} from '../../core'
import ts from 'typescript'
import {TrackingAreaTree} from './area-tree'
import {TrackingArea} from './area'
import type {CapturedItem} from './capturer'
import {AccessGrouper} from './access-grouper'


/** 
 * It helps to remember all references,
 * and replace an access node to reference if needed.
 */
export namespace TrackingReferences {

	/** State shared by TrackingReferences operations within one source file. */
	const getState = defineSessionState('TrackingReferences', () => ({
		referencedNodes: new Set<ts.Node>(),
		inlineReads: new Map<ts.Node, ts.Expression[]>(),
		internalReferencedCache: new Map<ts.Node, boolean>(),
	}))


	/** 
	 * Whether any descendant node has been referenced like `$ref_0 = xxx`.
	 * The referenced or internal referenced state is very like `FlowInterruption`,
	 * but it gets prepared only after tracking nodes captured.
	 */
	export function hasInternalReferenced(node: ts.Node): boolean {
		let cached = getState().internalReferencedCache.get(node)
		if (cached !== undefined) {
			return cached
		}

		let hasReferenced = getState().referencedNodes.has(node)
		if (!hasReferenced) {
			let childNodes = VisitTree.getChildNodes(node)
			hasReferenced = !!childNodes?.some(n => hasInternalReferenced(n))
		}

		getState().internalReferencedCache.set(node, hasReferenced)
		return hasReferenced
	}


	/** Keep a getter behind preceding operands and inside its original short-circuit branch. */
	export function referenceGetter(item: CapturedItem): boolean {
		if (item.type !== 'get' || typeof item.key === 'object' && !ts.isElementAccessChain(item.node)) {
			return false
		}

		let node = Packer.unwrapExpression(item.exp)
		if (getState().referencedNodes.has(node)) {
			return true
		}

		// A loop can suspend or exit before a deferred read. Track a complex
		// iterable immediately after its one evaluation, including call results.
		let iterable = item.key === '' && item.exp.parent && ts.isForOfStatement(item.exp.parent)
			&& item.exp.parent.expression === item.exp && shouldReference(node, item.exp.parent)
		let getter = transformContext.helper.access.isAccess(node) && !ts.isOptionalChain(node)
			&& transformContext.helper.isRaw(node) && shouldReferenceForSelf(node)

		if (iterable || getter) {
			let scope = DeclarationScopeTree.findClosest(node).findClosestToAddStatements()
			let name = scope.makeUniqueVariable('$ref_')
			scope.addVariable(name)
			let f = transformContext.factory
			let ref = f.createIdentifier(name)
			let reads: ts.Expression[] = []
			getState().inlineReads.set(node, reads)
			markReferenced(node)

			Interpolator.replace(node, InterpolationContentType.Reference, () => {
				let value = Interpolator.outputChildren(node) as ts.Expression
				return Packer.parenthesizeExpressions(f.createAssignment(ref, value), ...reads, ref)
			})
			return true
		}

		return !!findInlineReads(item.exp)
	}

	/** Descendant fields can share the captured getter result without breaking an optional chain. */
	function findInlineReads(node: ts.Expression): ts.Expression[] | undefined {
		node = Packer.unwrapExpression(node)

		while (true) {
			let reads = getState().inlineReads.get(node)
			if (reads) {
				return reads
			}

			if (!transformContext.helper.access.isAccess(node)
				|| ts.isElementAccessExpression(node) && !ts.isLiteralExpression(node.argumentExpression)
			) {
				break
			}

			node = Packer.unwrapExpression(node.expression)
		}

		return undefined
	}

	/** Computed keys retain their own guarded evaluation position. */
	export function emitInlineRead(item: CapturedItem): boolean {
		if (item.type !== 'get' || typeof item.key === 'object') {
			return false
		}

		let reads = findInlineReads(item.exp)
		if (!reads) {
			return false
		}

		reads.push(...AccessGrouper.makeExpressions([item], 'get'))
		return true
	}

	/** Find the innermost guarded key needed to construct a continued receiver. */
	export function getGuardedIndex(node: ts.Expression): ts.Expression | undefined {
		while (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) {
			if (ts.isElementAccessChain(node) && hasInternalReferenced(node.argumentExpression)) {
				return node.argumentExpression
			}

			node = node.expression
		}

		return undefined
	}

	/** Mark a node as referenced and invalidate cached ancestral results. */
	function markReferenced(node: ts.Node) {
		getState().referencedNodes.add(node)
		
		for (let current: ts.Node | undefined = node; current; current = current.parent) {
			getState().internalReferencedCache.delete(current)
		}
	}

	/** 
	 * Reference an expression if needed.
	 * Note `expNode` may not be raw node.
	 */
	export function mayReferenceExp(expNode: ts.Expression, toNode: ts.Node, area: TrackingArea) {

		// Use a reference variable to replace expression.
		if (shouldReference(expNode, toNode)) {
			reference(expNode, area)
			markReferenced(expNode)
		}
	}


	/** 
	 * After an node or any descendant nodes has been marked as will be assigned,
	 * and the output statement in the following of assignment statement,
	 */
	function shouldReference(node: ts.Node, toNode: ts.Node): boolean {
		if (getState().referencedNodes.has(node)) {
			return false
		}

		for (let descendant of transformContext.helper.walkInward(node)) {
			if (getState().referencedNodes.has(descendant)) {
				continue
			}

			// Not stop, child may be raw node.
			if (!transformContext.helper.isRaw(descendant)) {
				continue
			}

			if (shouldReferenceForSelf(descendant)) {
				return true
			}

			if (transformContext.helper.access.isAccess(descendant) || transformContext.helper.isVariableIdentifier(descendant)) {

				// To reference only when output after earliest assign place.
				let assignableNode = DeclarationScopeTree.whereWillBeAssignedBefore(descendant, toNode)
				if (!assignableNode) {
					continue
				}

				// Although it will be assigned, but has been referenced.
				if (getState().referencedNodes.has(assignableNode)) {
					continue
				}

				return true
			}
		}

		return false
	}


	/** 
	 * Whether be a complex expression like binary, and should be referenced.
	 * `a().b` -> `var $ref_; ...; $ref_ = a(); $ref_.b`
	 * or `a[i++]` -> `var _ref; ... ; $ref_ = i++; a[_ref]`
	 */
	function shouldReferenceForSelf(node: ts.Node): boolean {

		// `a && b`, `a || b`, `a ?? b`, `a + b`, `a, b`.
		if (ts.isBinaryExpression(node)) {
			return true
		}

		// `a++`, `++a`.
		if (ts.isPostfixUnaryExpression(node) || ts.isPrefixUnaryExpression(node)) {
			return true
		}

		// `a ? b : c`
		else if (ts.isConditionalExpression(node)) {
			return true
		}

		// An accessor can return a different receiver on each evaluation.
		else if (transformContext.helper.access.isAccess(node)) {
			let property = transformContext.helper.access.getPropertyNode(node)
			return !!transformContext.helper.symbol.resolveDeclaration(property, ts.isGetAccessorDeclaration)
		}

		// Calls and constructors allocate or select a receiver.
		else if (ts.isCallExpression(node) || ts.isNewExpression(node)) {
			return true
		}

		else {
			return false
		}
	}


	/** 
	 * Reference a complex expression to become a reference variable.
	 * 
	 * e.g.:
	 * 	   `a.b().c`-> `$ref_0 = a.b(); ... $ref_`
	 *     `a[b++]` -> `$ref_0 = b++; ... a[$ref_0]`
	 */
	function reference(node: ts.Node, area: TrackingArea) {
		let varDeclListNode = transformContext.helper.findOutwardUntil(node, area.node, ts.isVariableDeclaration)
		let varScope = DeclarationScopeTree.findClosest(node).findClosestToAddStatements()
		let refName = varScope.makeUniqueVariable('$ref_')

		// Insert one variable declaration to existing declaration list: `var ... $ref_0 = ...`
		if (varDeclListNode !== undefined) {
			
			// insert `var $ref_0 = a.b()` to found position.
			Modifier.addVariableAssignmentToList(node, varDeclListNode, refName)

			// replace `a.b()` -> `$ref_0`.
			Interpolator.replace(node, InterpolationContentType.Reference, () => transformContext.factory.createIdentifier(refName))
		}

		// Insert two: `var $ref_0`, and `$ref_0 = ...`
		else {
			let refPosition = TrackingAreaTree.findClosestPositionToAddStatements(node, InterpolationPosition.Before, area, false)
			let declAssignTogether = varScope.node === refPosition.area.node

			if (!DeclarationScopeTree.canSafelyMoveBeforeNode(node, refPosition.toNode)) {

				// let $ref_0 
				varScope.addVariable(refName)
				
				// Replace `$ref_0 = a.b()` to original position.
				Modifier.replaceReferenceAssignment(node, refName)
			}
			else if (declAssignTogether) {

				// Insert `let $ref_0 = a.b()` to found position.
				Modifier.addVariableAssignment(node, refPosition.toNode, refName)

				// replace `a.b()` -> `$ref_0`.
				Interpolator.replace(node, InterpolationContentType.Reference, () => transformContext.factory.createIdentifier(refName))
			}
			else {
				
				// let $ref_0 
				varScope.addVariable(refName)
				
				// Insert `$ref_0 = a.b()` to found position.
				Modifier.addReferenceAssignment(node, refPosition.toNode, refName)

				// replace `a.b()` -> `$ref_0`.
				Interpolator.replace(node, InterpolationContentType.Reference, () => transformContext.factory.createIdentifier(refName))
			}
		}
	}
}
