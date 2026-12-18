import ts from 'typescript'
import {Interpolator} from './interpolator'
import {createTransformSession, setTransformContext} from './global'
import {runPostVisitCallbacks, runPreVisitCallbacks} from './visitor-callbacks'
import {runSourceFilePrepass} from './source-file-prepass'
import {TransformerExtras} from '../../../compiler/out/patch'


/** 
 * It accepts a node,
 * can either return a function, which will be called after visited all children,
 * or return void to do nothing more.
 */
type VisitFunction<T extends ts.Node = any> = (node: T) => LeaveVisitor | void

/** Passing the visited node lets common visitors reuse their leave hooks. */
type LeaveVisitor = (node: ts.Node) => void

interface VisitorRegistration {
	visitor: VisitFunction
	order: number
}


/** Visitors that must inspect every node. */
const GenericVisitors: VisitorRegistration[] = []

/** Visitors indexed by the only node kinds they can handle. */
const VisitorsByKind: Map<ts.SyntaxKind, VisitorRegistration[]> = new Map()

/** Registration order is fixed across all nodes of the same kind. */
const DispatchByKind = new Map<ts.SyntaxKind, VisitorRegistration[]>()

let visitorOrder: number = 0


/** 
 * Define a visitor, and push it to visitor list.
 * `visit` will visit each node in depth-first order,
 * so you don't need to visit child nodes in each defined visitor.
 */
export function defineVisitor(visitor: VisitFunction): void
export function defineVisitor(kinds: ts.SyntaxKind | readonly ts.SyntaxKind[], visitor: VisitFunction): void
export function defineVisitor(
	kindsOrVisitor: ts.SyntaxKind | readonly ts.SyntaxKind[] | VisitFunction,
	visitor?: VisitFunction
) {
	DispatchByKind.clear()
	let registration: VisitorRegistration = {
		visitor: visitor ?? kindsOrVisitor as VisitFunction,
		order: visitorOrder++,
	}

	if (typeof kindsOrVisitor === 'function') {
		GenericVisitors.push(registration)
		return
	}

	let kinds = Array.isArray(kindsOrVisitor) ? kindsOrVisitor : [kindsOrVisitor]
	for (let kind of kinds) {
		let visitors = VisitorsByKind.get(kind)
		if (!visitors) {
			visitors = []
			VisitorsByKind.set(kind, visitors)
		}

		visitors.push(registration)
	}
}


/** Merge generic and specific registrations once per syntax kind. */
function getVisitors(kind: ts.SyntaxKind) {
	let visitors = DispatchByKind.get(kind)
	if (!visitors) {
		let specific = VisitorsByKind.get(kind)
		visitors = specific ? GenericVisitors.concat(specific).sort((a, b) => a.order - b.order) : GenericVisitors
		DispatchByKind.set(kind, visitors)
	}

	return visitors
}


/** Most nodes only need the tracking visitor's completion callback. */
function applyVisitors(node: ts.Node) {
	let visitors = getVisitors(node.kind)
	if (visitors.length === 1) {
		return visitors[0].visitor(node)
	}

	let first: LeaveVisitor | undefined
	let callbacks: LeaveVisitor[] | undefined

	for (let registration of visitors) {
		let callback = registration.visitor(node)
		if (!callback) {
			continue
		}

		if (first) {
			callbacks ??= [first]
			callbacks.push(callback)
		}
		else {
			first = callback
		}
	}

	return callbacks ?? first
}


/** Transformer entry, it will be call for each transformer. */
export function transformer(context: ts.TransformationContext, extras: TransformerExtras): ts.Transformer<ts.SourceFile> {
	setTransformContext(context, extras)

	return (sourceFile: ts.SourceFile) => {
		let session = createTransformSession(sourceFile)

		// Before visiting a source file.
		runPreVisitCallbacks()

		// Pre pass the source file for initializing some scope tree and visit tree.
		runSourceFilePrepass(sourceFile)

		function visitor(node: ts.Node): ts.Node {
			let after = applyVisitors(node)
			ts.visitEachChild(node, visitor, context)

			if (Array.isArray(after)) {
				for (let callback of after) {
					callback(node)
				}
			}
			else {
				after?.(node)
			}

			return node
		}

		// Now handle compiling.
		try {
			ts.visitNode(sourceFile, visitor)
			session.callJustVisitedCallbacks()
			runPostVisitCallbacks()

			return Interpolator.outputSelf(sourceFile) as ts.SourceFile
		}
		catch (err) {
			console.warn(`Failed to transform source file "${sourceFile.fileName}"!`)
			throw err
		}
	}
}
