/** Store the common single scoped method directly, promoting only when necessary. */
type Entry = EventListener | Listener[]


/** A wrapped, one-shot or additional handler. */
interface Listener {

	/** Identity used by off(). */
	handler: EventListener

	/** Component or other receiver. */
	scope: any

	/** Cleared on removal so an in-progress dispatch skips this listener. */
	callback: EventListener | null

	/** Remove before calling. */
	once: boolean
}


/** A single receiver is shared by all ordinary component methods on an element. */
interface ElementEvents {

	/** 
	 * The document root current event attaching.
	 * Use it for delegated event root validation.
	 */
	root: Document | null

	/** The shared receiver, or `undefined` when no direct function uses it. */
	scope: any

	/** Entries by event name. */
	handlers: Record<string, Entry>

	/** Number of registered types. */
	size: number
}


/** Private to this copy of the runtime. */
const EVENTS = Symbol('lupos.events')


/** Element with optional delegated event state. */
type Target = Element & {[EVENTS]?: ElementEvents}


/** Install each bubbling listener once for the lifetime of its document for event delegating. */
const ROOTS = /*#__PURE__*/new WeakMap<Document, Set<string>>()


/** Register without binding the common method or allocating a listener object for it. */
export function addDelegated(
	el: Target,
	type: string,
	handler: EventListener,
	scope: any,
	callback: EventListener,
	once: boolean
) {
	let root = el.ownerDocument
	let events: ElementEvents = el[EVENTS] ??= {root, scope: undefined, handlers: {}, size: 0}

	if (events.root !== root) {
		moveListeners(el, events, root)
	}

	let entry = events.handlers[type]
	if (!entry) {
		ensureListener(root, type)
		events.size++

		if (handler === callback && !once && (events.scope === undefined || events.scope === scope)) {
			events.scope = scope ?? null
			events.handlers[type] = handler
			return
		}
	}

	// Native addEventListener coalesces identical unbound callbacks.
	if (!scope && handler === callback && !once && entry) {
		if (typeof entry === 'function' ? !events.scope && entry === handler
			: entry.some(item => !item.scope && !item.once && item.callback === handler)) {
			return
		}
	}

	let item = {handler, scope, callback, once}
	if (typeof entry === 'function') {
		events.handlers[type] = [
			{handler: entry, scope: events.scope, callback: entry, once: false},
			item,
		]
		
		releaseUnusedScope(events)
	}
	else if (entry) {
		entry.push(item)
	}
	else {
		events.handlers[type] = [item]
	}
}


/** Releases the shared receiver when all remaining entries store their own receivers. */
function releaseUnusedScope(events: ElementEvents) {
	for (let type in events.handlers) {
		if (typeof events.handlers[type] === 'function') {
			return
		}
	}

	events.scope = undefined
}


/** Refresh delegation root after re-connected. */
export function refreshDelegation(el: Target) {
	let events = el[EVENTS]
	if (events) {
		let owner = el.ownerDocument
		let root = el.getRootNode() === owner ? owner : null

		if (events.root !== root) {
			moveListeners(el, events, root)
		}
	}
}


/** Validate event root document, and move root if needed. */
function moveListeners(el: Target, events: ElementEvents, root: Document | null) {
	for (let type in events.handlers) {
		if (!events.root) {
			el.removeEventListener(type, dispatchLocal)
		}

		if (root) {
			ensureListener(root, type)
		}
		else {
			el.addEventListener(type, dispatchLocal)
		}
	}

	events.root = root
}


/** As the fixed event scope binder to dispatch grouped event. */
function dispatchLocal(this: Element, event: Event) {
	dispatchGroup(event, event.type, this)
}


/** The shared dispatcher looks up handlers on the event path, never in a target list. */
function ensureListener(root: Document, type: string) {
	let types = ROOTS.get(root)
	if (!types) {
		ROOTS.set(root, types = new Set())
	}

	if (!types.has(type)) {
		root.addEventListener(type, dispatch)
		types.add(type)
	}
}


/** Match the original registration, including modifier wrappers. */
export function removeDelegated(target: EventTarget, type: string, handler: unknown, scope: any) {
	let el = target as Target
	let events = el[EVENTS]
	let entry = events?.handlers[type]

	if (!events || !entry) {
		return
	}

	if (typeof entry === 'function') {
		if (entry === handler && (!scope || events.scope === scope)) {
			clearType(el, events, type)
		}
	}
	else {
		for (let i = entry.length - 1; i >= 0; i--) {
			let item = entry[i]
			if ((item.handler === handler || item.callback === handler) && (!scope || item.scope === scope)) {
				item.callback = null
				entry.splice(i, 1)
			}
		}

		if (!entry.length) {
			clearType(el, events, type)
		}
	}
}


/** Removes an empty event type and releases any unused receiver. */
function clearType(el: Target, events: ElementEvents, type: string) {
	if (!events.root) {
		el.removeEventListener(type, dispatchLocal)
	}

	let direct = typeof events.handlers[type] === 'function'
	delete events.handlers[type]

	if (--events.size === 0) {
		delete el[EVENTS]
	}
	else if (direct) {
		releaseUnusedScope(events)
	}
}


/** Dispatches along the original path even if a native listener has already moved the target. */
function dispatch(this: Document, event: Event) {
	let type = event.type
	let first: Target | undefined
	let ancestors: Target[] | undefined

	for (let node of event.composedPath()) {
		if (node === this) {
			break
		}

		let events = (node as Target)[EVENTS]
		if (events?.root === this && events.handlers[type]) {
			if (!first) {
				first = node as Target
			}
			else {
				ancestors ??= []
				ancestors.push(node as Target)
			}
		}
	}

	if (!first) {
		return
	}

	// A single direct method needs only a temporary currentTarget. Native immediate
	// propagation already controls any subsequent listeners on the document.
	let events = first[EVENTS]!
	let entry = events.handlers[type]

	if (!ancestors && typeof entry === 'function' && !Object.hasOwn(event, 'currentTarget')) {
		try {
			Object.defineProperty(event, 'currentTarget', {configurable: true, value: first})
			invoke(entry, events.scope ?? first, event)
		}
		finally {
			Reflect.deleteProperty(event, 'currentTarget')
		}
		return
	}

	dispatchGroup(event, type, first, ancestors)
}


/** Emulate currentTarget and immediate stop only for managed listeners in this dispatch. */
function dispatchGroup(event: Event, type: string, first: Target, ancestors?: Target[]) {
	let current = first
	let immediate = false
	let originalTarget = Object.getOwnPropertyDescriptor(event, 'currentTarget')
	let originalStop = Object.getOwnPropertyDescriptor(event, 'stopImmediatePropagation')
	let stop = event.stopImmediatePropagation

	try {
		Object.defineProperty(event, 'currentTarget', {configurable: true, get: () => current})

		Object.defineProperty(event, 'stopImmediatePropagation', {
			configurable: true,
			value() {
				immediate = true
				stop.call(event)
			},
		})

		for (let i = 0; ; i++) {
			let events = current[EVENTS]
			let entry = events?.handlers[type]

			if (events && entry) {
				if (typeof entry === 'function') {
					invoke(entry, events.scope ?? current, event)
				}
				else {
					// Additions wait for the next dispatch. Removed entries are marked inactive.
					for (let item of entry.slice()) {
						let callback = item.callback
						if (!callback) {
							continue
						}

						if (item.once) {
							item.callback = null
							entry.splice(entry.indexOf(item), 1)
							if (!entry.length) {
								clearType(current, events, type)
							}
						}

						invoke(callback, item.scope ?? current, event)

						if (immediate) {
							break
						}
					}
				}
			}

			if (immediate || event.cancelBubble || !ancestors || i === ancestors.length) {
				break
			}
			
			current = ancestors[i]
		}
	}
	finally {
		restore(event, 'currentTarget', originalTarget)
		restore(event, 'stopImmediatePropagation', originalStop)
	}
}


/** Report listener exceptions independently, just as native dispatch does. */
function invoke(callback: EventListener, scope: any, event: Event) {
	try {
		callback.call(scope, event)
	}
	catch (error) {
		if (typeof globalThis.reportError === 'function') {
			globalThis.reportError(error)
		}
		else {
			console.error(error)
		}
	}
}


/** Leave the original event intact for subsequent native listeners. */
function restore(event: Event, key: string, descriptor?: PropertyDescriptor) {
	if (descriptor) {
		Object.defineProperty(event, key, descriptor)
	}
	else {
		Reflect.deleteProperty(event, key)
	}
}
