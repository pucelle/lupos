/** Cache event handler and scope. */
interface EventListenerItem {

	/** After once handler ran, will set it to null. */
	handler: Function | null

	scope: any
	once: boolean
}


/** Represents a single listener or an ordered list of listeners for one event type. */
type Listeners = EventListenerItem | EventListenerItem[]


/** Infer function parameters. */
type InferParameters<T> = T extends (...args: any) => any ? T extends (...args: infer P) => any ? P : any[] : any[]


/** 
 * For registering and firing event.
 * 
 * How to make event interfaces can be extended?
 * 
 * Assume:
 * ```
 * A<E = any> extents EventFirer<E> {}
 * B<E = BEvents> extents A<E> {}
 * ```
 * 
 * To be able to infer event parameters for `B`, can declare it as `B<{}>`, like:
 * ```
 * (this: B<{}>) {this.on(...)}
 * ```
 */
export class EventFirer<E = any> {

	/** The listeners for each event type. A single listener is stored directly. */
	private eventListenerMap?: Map<string, Listeners>

	/** Registers a handler with an optional receiver. */
	on<T extends keyof E>(type: T, handler: E[T], scope: unknown = null) {
		this.addListenerItem(type as string, handler, scope, false)
	}

	/** Registers a handler that is removed before its first call. */
	once<T extends keyof E>(type: T, handler: E[T], scope: unknown = null) {
		this.addListenerItem(type as string, handler, scope, true)
	}

	/**
	 * Registers a group of handlers and returns a function that removes only those registrations,
	 * even when handlers repeat.
	 */
	onMany(handlers: Partial<E>, scope: unknown = null): () => void {
		let items: [string, EventListenerItem][] = []

		for (let type of Object.keys(handlers) as (keyof E & string)[]) {
			let handler = handlers[type]
			if (handler !== undefined) {
				items.push([type, this.addListenerItem(type, handler, scope, false)])
			}
		}

		return () => {
			for (let [type, item] of items) {
				this.removeMatching(type, item)
			}

			items.length = 0
		}
	}

	/** Adds a listener in registration order and allocates storage on the first use. */
	private addListenerItem(type: string, handler: any, scope: unknown, once: boolean): EventListenerItem {
		let item = {handler, scope, once}
		let map = this.eventListenerMap ??= new Map<string, Listeners>()
		let current = map.get(type)

		if (!current) {
			map.set(type, item)
		}
		else if (Array.isArray(current)) {
			current.push(item)
		}
		else {
			map.set(type, [current, item])
		}

		return item
	}

	/** Removes matching registrations, optionally limiting removal to a specific receiver. */
	off<T extends keyof E>(type: T, handler: E[T], scope: any = null) {
		this.removeMatching(type as string, listener => listener.handler === handler && (!scope || listener.scope === scope))
	}

	/** Removes matching listeners while preserving the list used by any active dispatch. */
	private removeMatching(type: string, target: EventListenerItem | ((item: EventListenerItem) => boolean)) {
		let map = this.eventListenerMap
		let current = map?.get(type)
		if (!map || !current) {
			return
		}

		if (Array.isArray(current)) {
			let remaining: EventListenerItem[]
			if (typeof target === 'function') {
				remaining = current.filter(item => !target(item))
			}
			else {
				let index = current.indexOf(target)
				if (index < 0) {
					return
				}

				remaining = current.toSpliced(index, 1)
			}

			if (remaining.length > 0) {
				map.set(type, remaining.length === 1 ? remaining[0] : remaining)
				return
			}
		}
		else if (typeof target === 'function' ? !target(current) : current !== target) {
			return
		}

		map.delete(type)
		if (map.size === 0) {
			this.eventListenerMap = undefined
		}
	}

	/**
	 * Calls listeners in registration order.
	 * Listeners added during dispatch wait for the next event.
	 */
	fire<T extends keyof E>(type: T, ...args: InferParameters<E[T]>) {
		let current = this.eventListenerMap?.get(type as string)
		if (Array.isArray(current)) {
			for (let i = 0, length = current.length; i < length; i++) {
				this.invokeListener(type as string, current[i], args)
			}
		}
		else if (current) {
			this.invokeListener(type as string, current, args)
		}
	}

	/**
	 * Calls a listener.
	 * Removes a one-time listener first so a nested event cannot invoke it again.
	 */
	private invokeListener(type: string, listener: EventListenerItem, args: any[]) {
		let handler = listener.handler
		if (handler === null) {
			return
		}

		if (listener.once) {
			listener.handler = null
			this.removeMatching(type, listener)
		}

		if (args.length === 1) {
			handler.call(listener.scope, args[0])
		}
		else {
			handler.apply(listener.scope, args)
		}
	}

	/** Returns whether the callback is registered for the event and optional receiver. */
	hasListener(type: string, handler: Function, scope?: object): boolean {
		let current = this.eventListenerMap?.get(type)
		let matches = (item: EventListenerItem): boolean => item.handler === handler && (!scope || item.scope === scope)

		return Array.isArray(current) ? current.some(matches) : !!current && matches(current)
	}

	/** Returns whether any event has a registered listener. */
	hasListeners(): boolean {
		return !!this.eventListenerMap
	}

	/** Returns whether the specified event type has any listeners. */
	hasListenerType<T extends keyof E>(type: T): boolean {
		return this.eventListenerMap?.has(type as string) ?? false
	}

	/** Removes all listeners for every event type. */
	removeAllListeners() {
		this.eventListenerMap = undefined
	}
}
