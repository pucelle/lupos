import ts from 'typescript'
import {VisitTree} from './visit-tree'


/** Optional syntax filters apply to node callbacks only. */
export interface SourceFilePrepass {
	kinds?: readonly ts.SyntaxKind[]
	initialize?(sourceFile: ts.SourceFile): void
	enter?(node: ts.Node, index: number): void
	leave?(node: ts.Node, index: number): void
	complete?(sourceFile: ts.SourceFile): void
}


/** Hooks in registration order for one syntax kind. */
interface PrepassDispatch {
	enter: SourceFilePrepass[]
	leave: SourceFilePrepass[]
}


const SourceFilePrepasses: SourceFilePrepass[] = []
const DispatchByKind: PrepassDispatch[] = []


/** Register work to perform during the shared source-file prepass. */
export function defineSourceFilePrepass(prepass: SourceFilePrepass) {
	SourceFilePrepasses.push(prepass)
	DispatchByKind.length = 0
}


/** Build all source indexes that must be ready before the transforming visit. */
export function runSourceFilePrepass(sourceFile: ts.SourceFile) {
	for (let prepass of SourceFilePrepasses) {
		prepass.initialize?.(sourceFile)
	}

	let {indices, ends} = VisitTree.getIndexState()
	let nextIndex = 0

	/** Retain the preorder position on the call stack through the child traversal. */
	function visitor(node: ts.Node) {
		let index = nextIndex++
		indices.set(node, index)
		ends.push(index)

		let {enter, leave} = DispatchByKind[node.kind] ?? prepareDispatch(node.kind)
		if (enter.length === 1) {
			enter[0].enter!(node, index)
		}
		else {
			for (let i = 0; i < enter.length; i++) {
				enter[i].enter!(node, index)
			}
		}

		ts.forEachChild(node, visitor)

		ends[index] = nextIndex - 1
		if (leave.length === 1) {
			leave[0].leave!(node, index)
		}
		else {
			for (let i = 0; i < leave.length; i++) {
				leave[i].leave!(node, index)
			}
		}
	}

	visitor(sourceFile)

	for (let prepass of SourceFilePrepasses) {
		prepass.complete?.(sourceFile)
	}
}


/** Filter once per syntax kind, including late registrations by other transformer modules. */
function prepareDispatch(kind: ts.SyntaxKind): PrepassDispatch {
	let matching = SourceFilePrepasses.filter(hook => !hook.kinds || hook.kinds.includes(kind))
	let enter = matching.filter(hook => hook.enter)
	let leave = matching.filter(hook => hook.leave)
	
	return DispatchByKind[kind] = {enter, leave}
}
