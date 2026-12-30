import {addDelegated, removeDelegated} from './delegated-events'
import {addNative, removeNative} from './native-events'
import type {EventType, InferEventHandler} from './types'

export {removeDelegated as offDelegated, refreshDelegation} from './delegated-events'
export {removeNative as offNative} from './native-events'


/** Use delegate: false when native ordering or non-bubbling dispatch is required. */
export interface DOMEventOptions extends AddEventListenerOptions {

	/** Eligible bubbling events share a document listener by default. */
	delegate?: boolean
}


/** Represents a group of DOM event handlers whose parameter types depend on the event names. */
export type DOMEventHandlers = {
	[K in EventType]?: InferEventHandler<K>
}


/** Keep continuous input, non-bubbling events and custom event names on their targets. */
const DELEGATED_TYPES = /*#__PURE__*/new Set<string>([
	'click', 'dblclick', 'auxclick', 'contextmenu',
	'mousedown', 'mouseup', 'pointerdown', 'pointerup', 'pointercancel',
	'keydown', 'keyup', 'keypress', 'input', 'beforeinput', 'change',
	'focusin', 'focusout', 'submit', 'reset', 'copy', 'cut', 'paste',
])


/** Register a listener and report whether it was delegated. */
export function on<T extends EventType>(
	el: EventTarget,
	type: T,
	handler: InferEventHandler<T>,
	scope: any = null,
	options?: DOMEventOptions
): boolean {
	return bindEvent(el, type, handler, scope, handler, options)
}


/** Register a group of event listeners by a typed listeners object. */
export function onMany(
	el: EventTarget,
	handlers: DOMEventHandlers,
	scope: unknown = null,
	options?: DOMEventOptions
): () => void {
	let capture = !!options?.capture
	let entries: [EventType, EventListener][] = []

	for (let type of Object.keys(handlers) as EventType[]) {
		let handler = handlers[type] as EventListener | undefined
		if (handler) {

			// Each subscription needs a distinct callback so it can be removed independently.
			let callback = handler.bind(scope ?? el)

			on(el, type, callback, null, options)
			entries.push([type, callback])
		}
	}

	return () => {
		for (let [type, callback] of entries) {
			off(el, type, callback, null, capture)
		}

		entries.length = 0
	}
}


/** Remove before invoking the handler, including during recursive dispatch. */
export function once<T extends EventType>(
	el: EventTarget,
	type: T,
	handler: InferEventHandler<T>,
	scope: any = null,
	options?: DOMEventOptions
) {
	on(el, type, handler, scope, {...options, once: true})
}


/** Modifier wrappers keep the original handler and scope for removal. */
export function bindEvent(
	el: EventTarget,
	type: EventType,
	handler: InferEventHandler<any>,
	scope: any,
	boundHandler: InferEventHandler<any>,
	options?: DOMEventOptions
): boolean {
	if (canDelegate(el, type, options)) {
		addDelegated(el, type, handler, scope, boundHandler, !!options?.once)
		return true
	}
	else {
		addNative(el, type, handler, scope, boundHandler, options)
		return false
	}
}


/** Only connected light-DOM elements have a reliable route to their owner document. */
function canDelegate(el: EventTarget, type: string, options?: DOMEventOptions): el is Element {
	return options?.delegate !== false && !options?.capture && !options?.passive && !options?.signal
		&& DELEGATED_TYPES.has(type)
		&& (el as Node).nodeType === 1 && (el as Element).isConnected
		&& (el as Element).getRootNode() === (el as Element).ownerDocument
		&& Object.isExtensible(el)
}


/** Match actual registrations even after detachment, adoption or a change of options. */
export function off<T extends EventType>(
	el: EventTarget,
	type: T,
	handler: InferEventHandler<T>,
	scope: any = null,
	capture = false
) {
	if (!capture) {
		removeDelegated(el, type, handler, scope)
	}
	
	removeNative(el, type, handler, scope, capture)
}
