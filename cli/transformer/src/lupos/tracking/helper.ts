import ts from 'typescript'


/** How the flow was interrupted. */
export enum FlowInterruptionTypeMask {

	/** Currently be or after which return. */
	Return = 1,

	/** Currently be or after which break or continue. */
	BreakLike = 2,

	/** Currently be or after which yield. */
	Yield = 4,

	/** Currently be or after which stops synchronous execution. */
	Await = 8,

	/** 
	 * Currently be or after which may stop synchronous execution.
	 * Like `if (xxx) {await ...}`.
	 */
	ConditionalAwait = 16,

	/** Execution may resume in a different update cycle. */
	Suspension = Await | ConditionalAwait | Yield,
}


export namespace TrackingHelper {
		
	/** 
	 * Get flow interruption type,
	 * it represents whether flow was interrupted be `return` with content,
	 * `yield`, `await`, or arrow function with implicit returning.
	 */
	export function getFlowInterruptionType(node: ts.Node): FlowInterruptionTypeMask | 0 {
		if (node.parent?.kind === ts.SyntaxKind.ArrowFunction
			&& node === (node.parent as ts.ArrowFunction).body && !ts.isBlock(node)
		) {
			return FlowInterruptionTypeMask.Return
		}

		switch (node.kind) {
			case ts.SyntaxKind.ReturnStatement:
				return FlowInterruptionTypeMask.Return
			case ts.SyntaxKind.BreakStatement:
			case ts.SyntaxKind.ContinueStatement:
				return FlowInterruptionTypeMask.BreakLike
			case ts.SyntaxKind.YieldExpression:
				return FlowInterruptionTypeMask.Yield
			case ts.SyntaxKind.AwaitExpression:
				return FlowInterruptionTypeMask.Await
			default:
				return 0
		}
	}
}