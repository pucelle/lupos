import ts from 'typescript'
import {defineVisitor} from '../../core'
import {TrackingAreaTree} from './area-tree'


/** Reuse exit callbacks instead of closing over a node or area. */
defineVisitor((node: ts.Node) => TrackingAreaTree.enterNode(node) ? leaveArea : leaveNode)


/** Complete an ordinary node and check for range endings. */
function leaveNode(node: ts.Node) {
	TrackingAreaTree.leaveNode(node, false)
}


/** Complete a node with its own tracking area. */
function leaveArea(node: ts.Node) {
	TrackingAreaTree.leaveNode(node, true)
}
