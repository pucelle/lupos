import ts from 'typescript'
import {DeclarationScopeTree, InterpolationContentType, Interpolator, Modifier, Packer, transformContext} from '../../core'
import type {CapturedItem} from './capturer'


/** A logical assignment only notifies after its short-circuit test accepts the write. */
export namespace LogicalAssignment {

	/** Map the assignment to the operator which selects the write branch. */
	function operator(node: ts.Node) {
		if (ts.isBinaryExpression(node)) {
			switch (node.operatorToken.kind) {
				case ts.SyntaxKind.AmpersandAmpersandEqualsToken: return ts.SyntaxKind.AmpersandAmpersandToken
				case ts.SyntaxKind.BarBarEqualsToken: return ts.SyntaxKind.BarBarToken
				case ts.SyntaxKind.QuestionQuestionEqualsToken: return ts.SyntaxKind.QuestionQuestionToken
			}
		}

		return undefined
	}

	/** Keep the condition and write together during optimization. */
	export function matches(item: CapturedItem): boolean {
		let parent = item.node.parent
		
		return item.type === 'set' && ts.isBinaryExpression(parent)
			&& parent.left === item.node && operator(parent) !== undefined
	}

	/** Preserve the reference, computed key and result even when the right operand changes them. */
	export function emit(item: CapturedItem): boolean {
		if (!matches(item)) {
			return false
		}

		let assignment = item.node.parent as ts.BinaryExpression
		let scope = DeclarationScopeTree.findClosest(assignment).findClosestToAddStatements()
		let f = transformContext.factory

		/** Reserve a temporary only when its value is used more than once. */
		function temporary() {
			let name = scope.makeUniqueVariable('$ref_')
			scope.addVariable(name)
			return f.createIdentifier(name)
		}

		let receiver = item.exp.kind === ts.SyntaxKind.ThisKeyword ? undefined : temporary()
		let index = typeof item.key === 'object' ? temporary() : undefined
		let result = ts.isExpressionStatement(assignment.parent) ? undefined : temporary()

		Modifier.addImport('trackSetOne', 'lupos')

		Interpolator.replace(assignment, InterpolationContentType.Tracking, () => {
			let target = Interpolator.outputSelfUnique(item.exp) as ts.Expression

			let key = typeof item.key === 'string' ? f.createStringLiteral(item.key)
				: typeof item.key === 'number' ? Packer.createNumeric(item.key)
				: Interpolator.outputSelfUnique(item.key) as ts.Expression

			/** The first access saves the receiver and key at the original evaluation site. */
			function access(read: boolean) {
				let exp = receiver && read ? f.createAssignment(receiver, target) : receiver ?? target

				if (ts.isPropertyAccessExpression(item.node)) {
					return f.createPropertyAccessExpression(exp, item.node.name)
				}

				return f.createElementAccessExpression(exp, index && read ? f.createAssignment(index, key) : index ?? key)
			}

			let right = Interpolator.outputSelfUnique(assignment.right) as ts.Expression
			let write = f.createAssignment(access(false), right)
			let notify = f.createCallExpression(f.createIdentifier('trackSetOne'), undefined, [receiver ?? target, index ?? key])

			let branch = result
				? Packer.parenthesizeExpressions(f.createAssignment(result, write), notify, result)
				: Packer.parenthesizeExpressions(write, notify)

			return f.createBinaryExpression(access(true), operator(assignment)!, branch)
		})

		return true
	}
}
