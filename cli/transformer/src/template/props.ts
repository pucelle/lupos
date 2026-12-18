import type ts from 'typescript'
import type {HTMLAttribute, HTMLNode} from '../lupos-ts-module'
import {ObservedChecker, TrackingPatch} from '../lupos'


/** Reserve explicit properties before either host emits the bag, regardless of attribute order. */
export function getExplicitProperties(node: HTMLNode): string[] {
	let names: string[] = []

	for (let attr of node.attrs ?? []) {
		if (attr.name.startsWith('.')) {
			names.push(attr.name.replace(/^\.\.?/, ''))
		}
	}
	
	return names
}


/** Only a later binding reference can observe this binding's identity. */
export function hasBindingReference(node: HTMLNode, attr: HTMLAttribute) {
	return node.attrs?.some(item => item.name === ':ref.binding' && item.start > attr.start)
}


/** Track mutable collection contents while the parent render tracker is active. */
export function trackMembersOf(node: ts.Expression) {
	if (ObservedChecker.getElementsObserved(node)) {
		TrackingPatch.addCustomTracking(node, 'get', node, '')
	}
}
