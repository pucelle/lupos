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

	/** Fixed flow markers shared by area classification and capture. */
	export const FLOW_BY_KIND = new Uint8Array(ts.SyntaxKind.Count)
	
	FLOW_BY_KIND[ts.SyntaxKind.ReturnStatement] = FlowInterruptionTypeMask.Return
	FLOW_BY_KIND[ts.SyntaxKind.BreakStatement] = FLOW_BY_KIND[ts.SyntaxKind.ContinueStatement] = FlowInterruptionTypeMask.BreakLike
	FLOW_BY_KIND[ts.SyntaxKind.YieldExpression] = FlowInterruptionTypeMask.Yield
	FLOW_BY_KIND[ts.SyntaxKind.AwaitExpression] = FlowInterruptionTypeMask.Await

	/** An expression-bodied arrow implicitly returns its body. */
	export function isImplicitReturn(node: ts.Node): boolean {
		return node.parent?.kind === ts.SyntaxKind.ArrowFunction
			&& node === (node.parent as ts.ArrowFunction).body && !ts.isBlock(node)
	}

	/** Implicit returns take precedence, including an arrow whose body is an await. */
	export function getFlowInterruptionType(node: ts.Node): FlowInterruptionTypeMask | 0 {
		return isImplicitReturn(node) ? FlowInterruptionTypeMask.Return : FLOW_BY_KIND[node.kind]
	}
}