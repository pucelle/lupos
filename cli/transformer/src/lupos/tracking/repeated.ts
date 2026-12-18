import ts from 'typescript'
import {defineSessionState, DeclarationScopeTree, InterpolationContentType, InterpolationPosition, Interpolator, Packer, transformContext} from '../../core'
import {AccessGrouper} from './access-grouper'
import type {TrackingArea} from './area'
import {TrackingAreaTypeMask} from './area-tree'
import type {CapturedItem} from './capturer'
import {FlowInterruptionTypeMask} from './helper'


/** Keep guards local to a single execution of a synchronous loop or array method. */
export namespace RepeatedTracking {

	/** State shared by RepeatedTracking operations within one source file. */
	const getState = defineSessionState('RepeatedTracking', () => ({
		notifications: new Map<ts.Statement, Map<string | number, ts.Identifier>>(),
	}))

	/** Select a guard for each repeated read and batch eligible writes. */
	export function prepare(items: CapturedItem[], area: TrackingArea, toNode: ts.Node, position: InterpolationPosition) {
		if (!items.length) {
			return items
		}

		let statement = findStatement(area)
		if (!statement) {
			return items.filter(item => !emitCallbackWrite(item))
		}

		// Nested receivers can be replaced even when the root is always the same instance.
		let reads: CapturedItem[] = []
		let nested: CapturedItem[] = []
		let remaining: CapturedItem[] = []

		for (let item of items) {
			if (item.type !== 'get' || item.referencedAtInternal || typeof item.key === 'object') {
				remaining.push(item)
				continue
			}

			let receiver = Packer.unwrapExpression(item.exp)
			if (receiver.kind === ts.SyntaxKind.ThisKeyword) {
				reads.push(item)
			}
			else if (isInstancePath(receiver)) {
				nested.push(item)
			}
			else {
				remaining.push(item)
			}
		}

		if (reads.length) {
			let flag = addLocal(statement, '$tracked_', transformContext.factory.createFalse())
			let f = transformContext.factory
			let expressions = AccessGrouper.makeExpressions(reads, 'get', toNode)
			let capture = Packer.parenthesizeExpressions(...expressions, f.createAssignment(flag, f.createTrue()))

			Interpolator.add(toNode, {
				position,
				contentType: InterpolationContentType.Tracking,
				exps: () => f.createLogicalOr(flag, capture),
			})
		}

		if (nested.length) {
			guardReceivers(statement, nested, toNode, position)
		}

		return remaining.filter(item => !batchWrite(statement, item) && !emitCallbackWrite(item))
	}

	/** Leave computed keys, optional chains and calls at their original evaluation sites. */
	function isInstancePath(receiver: ts.Expression) {
		while (ts.isPropertyAccessExpression(receiver) && !ts.isPropertyAccessChain(receiver)) {
			receiver = Packer.unwrapExpression(receiver.expression)
		}

		return receiver.kind === ts.SyntaxKind.ThisKeyword
	}

	/** Compare every nested receiver independently, evaluating its tracking expression once. */
	function guardReceivers(
		statement: ts.Statement,
		items: CapturedItem[],
		toNode: ts.Node,
		position: InterpolationPosition
	) {
		let f = transformContext.factory
		let current = addLocal(statement, '$receiver_')
		let expressions = AccessGrouper.makeExpressions(items, 'get', toNode, (type, receiver, keys) => {
			let previous = addLocal(statement, '$previous_')
			let changed = f.createStrictInequality(previous, f.createAssignment(current, receiver))
			let read = AccessGrouper.createCall(type, f.createAssignment(previous, current), keys)
			return f.createLogicalAnd(changed, read)
		})

		Interpolator.add(toNode, {
			position,
			contentType: InterpolationContentType.Tracking,
			exps: () => expressions,
		})
	}

	/** Stop at the closest repeated body, template boundary, suspension or autonomous function. */
	function findStatement(area: TrackingArea): ts.Statement | undefined {
		for (let current: TrackingArea | null = area; current; current = current.parent) {
			if (current.type & TrackingAreaTypeMask.TemplateFor) {
				break
			}

			if (current.type & TrackingAreaTypeMask.IterationContent) {
				let loop = current.parent!

				// Only batch when every normal exit reaches the trailing notification.
				if (!loop.state.isSuspendingIteration && !loop.state.hasEscapingJump
					&& !(loop.state.flowInterruptionType & FlowInterruptionTypeMask.Return)
					&& ts.isIterationStatement(loop.node, false)
					&& Packer.canPutStatements(loop.node.parent)
				) {
					return loop.node
				}

				break
			}

			if (current.type & TrackingAreaTypeMask.FunctionLike) {
				let fn = current.node
				if (current.type & TrackingAreaTypeMask.InstantlyRunFunction && ts.isArrowFunction(fn)
					&& ts.isCallExpression(fn.parent) && !fn.modifiers?.some(m => m.kind === ts.SyntaxKind.AsyncKeyword)
					&& !(current.state.flowInterruptionType & FlowInterruptionTypeMask.Suspension)
				) {
					let statement = ts.findAncestor(fn.parent, n => ts.isStatement(n) || ts.isFunctionLike(n))
					if (statement && ts.isStatement(statement) && Packer.canPutStatements(statement.parent)
						&& !ts.isIterationStatement(statement, false)
					) {
						return statement
					}
				}

				break
			}
		}

		return undefined
	}

	/** Each execution of a repeated statement gets fresh guard state. */
	function addLocal(statement: ts.Statement, prefix: string, initial?: ts.Expression) {
		let f = transformContext.factory
		let scope = DeclarationScopeTree.findClosest(statement.parent)
		let local = f.createIdentifier(scope.makeUniqueVariable(prefix))

		Interpolator.before(statement, InterpolationContentType.Declaration, () => {
			return f.createVariableDeclarationList([
				f.createVariableDeclaration(local, undefined, undefined, initial),
			], ts.NodeFlags.Let)
		})

		return local
	}

	/** An expression-bodied callback must notify after the write and return its original result. */
	function emitCallbackWrite(item: CapturedItem): boolean {
		if (item.type !== 'set' || !item.node.parent || !ts.isArrowFunction(item.node.parent.parent)
			|| item.node.parent.parent.body !== item.node.parent
			|| !transformContext.helper.assign.isAssignment(item.node.parent)
		) {
			return false
		}

		afterCallbackWrite(item.node.parent, AccessGrouper.makeExpressions([item], 'set'))
		return true
	}

	/** Preserve callback results, including postfix increments, across the notification. */
	function afterCallbackWrite(write: ts.Node, after: ts.Expression[]) {
		let f = transformContext.factory
		let result = f.createUniqueName('$result')

		Interpolator.replace(write, InterpolationContentType.Tracking, () => f.createBlock([
			f.createVariableStatement(undefined, f.createVariableDeclarationList([
				f.createVariableDeclaration(result, undefined, undefined, Interpolator.outputChildren(write) as ts.Expression),
			], ts.NodeFlags.Let)),
			...Packer.toStatements(after),
			f.createReturnStatement(result),
		], true))
	}

	/** Mark a completed field write at its actual site. Leave computed and indirect writes local. */
	function batchWrite(statement: ts.Statement, item: CapturedItem): boolean {
		if (item.type !== 'set' || item.exp.kind !== ts.SyntaxKind.ThisKeyword || item.referencedAtInternal
			|| typeof item.key === 'object' || item.optional || item.key === ''
		) {
			return false
		}

		let write = item.node.parent
		let site = write.parent
		let arrow = ts.isArrowFunction(site) && site.body === write

		if (!ts.isExpressionStatement(site) && !arrow) {
			return false
		}

		if (!ts.isIterationStatement(statement, false)
			&& !(ts.isExpressionStatement(statement) && ts.isCallExpression(statement.expression))
		) {
			return false
		}

		let flags = getState().notifications.get(statement)
		if (!flags) {
			flags = new Map()
			getState().notifications.set(statement, flags)
		}

		// Mutually exclusive paths writing the same key share one completion flag.
		let flag = flags.get(item.key)
		if (!flag) {
			flag = addLocal(statement, '$written_', transformContext.factory.createFalse())
			flags.set(item.key, flag)
			notifyAfter(statement, flag, item)
		}

		let f = transformContext.factory
		let mark = f.createAssignment(flag, f.createTrue())

		if (arrow) {
			afterCallbackWrite(write, [mark])
		}
		else {
			Interpolator.after(site, InterpolationContentType.Tracking, () => mark)
		}

		return true
	}

	/** An unlabeled break reaches the trailing check just like normal completion. */
	function notifyAfter(statement: ts.Statement, flag: ts.Identifier, item: CapturedItem) {
		let f = transformContext.factory
		let calls = AccessGrouper.makeExpressions([item], 'set')
		
		Interpolator.after(statement, InterpolationContentType.Tracking, () => {
			return f.createIfStatement(flag, f.createBlock(Packer.toStatements(calls), true))
		})
	}
}
