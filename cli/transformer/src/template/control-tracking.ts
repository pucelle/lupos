import ts from 'typescript'
import {DeclarationScopeTree, transformContext} from '../core'
import {ObservedChecker, ObservedStateMask, TrackingAreaTree, TrackingAreaTypeMask, TrackingPatch, TrackingRanges} from '../lupos'
import {ForHeader, ForRenderer, HTMLNode, TemplateSlotPlaceholder} from '../lupos-ts-module'


/** Whether the fallback can change independently of its promise. */
export function hasAwaitInputs(node: HTMLNode) {
	return !!TemplateSlotPlaceholder.getSlotIndices(node.getContentString())?.length
}


/** Keep condition and body reads inside their generated lazy branches. */
export function trackBranches(
	template: ts.TemplateLiteral,
	values: ts.Expression[],
	conditions: (number | null)[],
	contents: (string | null)[]
) {
	let branches = contents.map(content => content ? TemplateSlotPlaceholder.getSlotIndices(content) ?? [] : [])
	let end = -1
	for (let i = 0; i < conditions.length; i++) {
		end = Math.max(end, conditions[i] ?? -1, branches[i].at(-1) ?? -1)
	}

	for (let i = 0; i < conditions.length; i++) {
		let index = conditions[i]
		let indices = branches[i]

		if (index !== null) {
			TrackingAreaTree.specifyType(values[index], TrackingAreaTypeMask.ConditionalCondition)
		}

		trackBody(template, values, indices, TrackingAreaTypeMask.ConditionalContent)
		if (index !== null) {
			let type = TrackingAreaTypeMask.Conditional
			if (i > 0) {
				type |= TrackingAreaTypeMask.ConditionalContent
			}

			TrackingRanges.markRange(template, values[index].parent, values[end].parent, type)
		}
	}
}


/** Register generated parameters and contain captures inside the per-item callback. */
export function trackLoop(
	template: ts.TemplateLiteral,
	values: ts.Expression[],
	header: ForHeader | null,
	renderer: ForRenderer | null,
	keyIndex: number | null,
	content: string,
	trackCollection: boolean
) {
	if (header) {
		let declaration = values[header.declarationIndex]
		let scope = DeclarationScopeTree.findClosest(declaration)

		// The header becomes a parameter list, never a runtime expression.
		TrackingPatch.ignore(declaration)
		for (let name of header.names) {
			scope.setLocalVariable(name.text, name)
		}
	}

	let indices = TemplateSlotPlaceholder.getSlotIndices(content) ?? []

	let source = header?.iterableIndex ?? renderer?.iterableIndex
	if (source !== undefined) {
		let iterable = values[source]

		// Paint tracks iteration inside the loop.
		// HTML reads the collection during the owner's update.
		if (trackCollection && ObservedChecker.getElementsObserved(iterable)) {
			TrackingPatch.forceTrackType(iterable, ObservedStateMask.Elements)
			TrackingPatch.addCustomTracking(iterable, 'get', iterable, '')
		}

		if (ObservedChecker.getIteratedElementsObserved(iterable)) {
			if (keyIndex !== null) {
				trackParameter(values[keyIndex])
			}

			// Only independently queued loops capture callback reads in a separate tracker.
			if (renderer && !trackCollection) {
				trackParameter(values[renderer.rendererIndex])
			}

			let names = new Set(header?.valueNames.map(name => name.text))
			let visit = (node: ts.Node) => {
				if (transformContext.helper.isVariableIdentifier(node) && names.has(node.text)) {
					TrackingPatch.forceTrackType(node, ObservedStateMask.Elements)
				}
				ts.forEachChild(node, visit)
			}

			for (let index of indices) {
				visit(values[index])
			}
		}
	}

	trackBody(template, values, indices, TrackingAreaTypeMask.ConditionalContent | TrackingAreaTypeMask.TemplateFor)
}


/** Key selectors and renderer callbacks receive observed items from the iterable. */
function trackParameter(node: ts.Expression) {
	if ((ts.isArrowFunction(node) || ts.isFunctionExpression(node)) && node.parameters[0]) {
		TrackingPatch.forceTrackType(node.parameters[0], ObservedStateMask.Elements)
	}
}


/** Mark a contiguous range of source substitutions as a deferred body. */
function trackBody(template: ts.TemplateLiteral, values: ts.Expression[], indices: number[], type: TrackingAreaTypeMask) {
	if (indices.length) {
		TrackingRanges.markRange(template, values[indices[0]].parent, values[indices[indices.length - 1]].parent, type)
	}
}
