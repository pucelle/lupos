import {applyPrepared, BUTTON_NAME_MODIFIERS, type Names, prepare} from './event-modifiers'
import * as DOMEvents from './dom-events'
import {ControlKeyCode, getShortcutKey, getShortcutCode, ShortcutKey} from './event-keys'
import {EventType, InferEventHandler} from './types'


/** Event handler. */
type EventHandler = (e: Event) => void

/** All event modifiers organized by event type. */
type EventModifiers = {
	keydown: (typeof GLOBAL_EVENT_MODIFIERS)[number] | ShortcutKey
	keyup: (typeof GLOBAL_EVENT_MODIFIERS)[number] | ShortcutKey
	keypress: (typeof GLOBAL_EVENT_MODIFIERS)[number] | ShortcutKey

	mousedown: MouseEventModifiers
	mousemove: MouseEventModifiers
	mouseup: MouseEventModifiers
	mouseout: MouseEventModifiers
	mouseenter: MouseEventModifiers
	mouseleave: MouseEventModifiers
	
	pointerover: MouseEventModifiers
	pointerenter: MouseEventModifiers
	pointerdown: MouseEventModifiers
	pointermove: MouseEventModifiers
	pointerup: MouseEventModifiers
	pointercancel: MouseEventModifiers
	pointerout: MouseEventModifiers
	pointerleave: MouseEventModifiers
	pointerrawupdate: MouseEventModifiers
	gotpointercapture: MouseEventModifiers
	lostpointercapture: MouseEventModifiers

	click: (typeof GLOBAL_EVENT_MODIFIERS)[number] | keyof typeof BUTTON_NAME_MODIFIERS | ControlKeyCode
	dblclick: (typeof GLOBAL_EVENT_MODIFIERS)[number] | keyof typeof BUTTON_NAME_MODIFIERS | ControlKeyCode
	change: (typeof CHANGE_EVENT_MODIFIERS | typeof GLOBAL_EVENT_MODIFIERS)[number] | ControlKeyCode
	wheel: (typeof WHEEL_EVENT_MODIFIERS | typeof GLOBAL_EVENT_MODIFIERS)[number] | ControlKeyCode
}

type MouseEventModifiers = (typeof GLOBAL_EVENT_MODIFIERS)[number] | keyof typeof BUTTON_NAME_MODIFIERS | ControlKeyCode

/** Get event modifiers by event type. */
export type EventModifierByType<T extends string> = T extends keyof EventModifiers
	? EventModifiers[T]
	: (typeof GLOBAL_EVENT_MODIFIERS)[number]


/** Modifiers to filter events by event actions. */
const GLOBAL_EVENT_MODIFIERS = ['native', 'capture', 'self', 'once', 'prevent', 'stop', 'passive'] as const

/** Modifiers to filter change events. */
const CHANGE_EVENT_MODIFIERS = ['check', 'uncheck'] as const

/** Modifiers to filter wheel events. */
const WHEEL_EVENT_MODIFIERS = ['up', 'down'] as const

/** Filter key event by event key. */
function keyEventFilter(e: KeyboardEvent, modifiers: string[]): boolean {
	let key = getShortcutKey(e)
	let code = getShortcutCode(e)
	
	return modifiers.includes(key) || modifiers.includes(code)
}

/** Filter change event by checkbox checked state. */
function changeEventFilter(e: Event, [modifier]: string[]): boolean {
	let checked = (e.target as HTMLInputElement).checked

	return checked && modifier === 'check'
		|| !checked && modifier === 'uncheck'
}

/** Event filters to limit by event type. */
const EVENT_FILTERS = {
	keydown: keyEventFilter,
	keyup: keyEventFilter,
	keypress: keyEventFilter,
	change: changeEventFilter,
}


/**
 * Register an event listener on an element with modifiers.
 * @param modifiers: can specify some modifier to limit event handler only be called when modifiers match.
 */
export function on<T extends EventType>(
	el: EventTarget,
	type: T,
	modifiers: readonly EventModifierByType<T>[] | null,
	handler: InferEventHandler<T>,
	scope: any = null,
	options: DOMEvents.DOMEventOptions = {}
): boolean {
	let names: Names | null = modifiers

	// A document listener runs too late to stop propagation to native ancestors.
	let native = names?.includes('native') || names?.includes('stop')
	let capture = names?.includes('capture')
	let passive = names?.includes('passive')

	if (native || capture || passive) {
		options = {
			...options,
			delegate: native ? false : options.delegate,
			capture: capture || options.capture,
			passive: passive || options.passive,
		}
	}

	// A direct listener without filters needs no callback wrapper.
	if (names?.length === 1 && names[0] === 'native') {
		return DOMEvents.on(el, type, handler, scope, options)
	}

	// The backend would consume `once` before the wrapper can reject a nonmatching event.
	let wrappedHandler = wrapHandler(el, type, names, handler as EventHandler, scope, options)
	if (options.once) {
		options = {...options, once: false}
	}

	return DOMEvents.bindEvent(el, type, handler, scope, wrappedHandler, options)
}


/** Creates a listener that consumes a one-shot registration only after all filters match. */
function wrapHandler(
	el: EventTarget,
	type: EventType,
	modifiers: Names | null,
	handler: EventHandler,
	scope: any,
	options: DOMEvents.DOMEventOptions
): EventHandler {
	let filter = Object.hasOwn(EVENT_FILTERS, type) ? EVENT_FILTERS[type as keyof typeof EVENT_FILTERS] : undefined
	let names = modifiers ?? []
	let filters = filter && names.filter(name => !GLOBAL_EVENT_MODIFIERS.includes(name as any))
	let settings = names.prepared ?? prepare(names)
	let once = settings.once || options.once
	let capture = !!options.capture

	return function wrappedHandler(e: Event) {
		if (filter && filters?.length && !filter(e as any, filters)) {
			return
		}

		if (!applyPrepared(el, e, settings, e as MouseEvent)) {
			return
		}

		if (once) {
			DOMEvents.off(el, type, wrappedHandler, scope, capture)
		}

		handler.call(scope, e)
	}
}


/** 
 * Unbind all event listeners that match specified parameters.
 * Note it equals to `DOMEvents.off`.
 */
export function off<T extends EventType>(el: EventTarget, type: T, handler: InferEventHandler<T>, scope: any = null, capture = false) {
	DOMEvents.off(el, type, handler, scope, capture)
}
