import type ts from 'typescript'
import type {HTMLNode} from '../lupos-ts-module'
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


/** Track mutable collection contents while the parent render tracker is active. */
export function trackMembersOf(node: ts.Expression) {
	if (ObservedChecker.getElementsObserved(node)) {
		TrackingPatch.addCustomTracking(node, 'get', node, '')
	}
}
