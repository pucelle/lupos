import {InternalListMap} from '../structs/map'


/** Cache event handler and scope. */
interface EventListenerItem {
	handler: any
	scope: any
	once: boolean
}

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

	private eventListenerMap: InternalListMap<string, EventListenerItem> = new InternalListMap()

	/** Register a handler with its receiver. */
	on<T extends keyof E>(type: T, handler: E[T], scope: unknown = null) {
		this.addListenerItem(type, handler, scope, false)
	}

	/** Register a handler that is removed before its first invocation. */
	once<T extends keyof E>(type: T, handler: E[T], scope: unknown = null) {
		this.addListenerItem(type, handler, scope, true)
	}

	/** Register multiple events and return a disposer to these registrations. */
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
				this.eventListenerMap.delete(type, item)
			}

			items.length = 0
		}
	}

	/** Register one listener item. */
	private addListenerItem<T extends keyof E>(type: T, handler: E[T], scope: unknown, once: boolean) {
		let item = {handler, scope, once}
		this.eventListenerMap.add(type as string, item)

		return item
	}

	/** 
	 * Unbind event listener.
	 * If listener binds a `scope`, here must match it to remove the listener.
	 */
	off<T extends keyof E>(type: T, handler: E[T], scope: any = null) {
		for (let subType of [type]) {
			let listeners = this.eventListenerMap.get(subType as string)
			if (!listeners) {
				continue
			}

			for (let i = listeners.length - 1; i >= 0; i--) {
				let listener = listeners[i]
				if (listener.handler === handler && (!scope || listener.scope === scope)) {
					this.eventListenerMap.delete(subType as string, listener)
				}
			}
		}
	}

	/** 
	 * Fire a event in `type`, and can specify parameters `args`.
	 * Strongly suggest call it as protected type.
	 */
	fire<T extends keyof E>(type: T, ...args: InferParameters<E[T]>) {
		let listeners = this.eventListenerMap.get(type as string)
		if (listeners) {

			// Avoid newly bound handler got fired.
			listeners = [...listeners]

			for (let i = 0; i < listeners.length; i++) {
				let listener = listeners[i]

				if (listener.once === true) {
					this.eventListenerMap.delete(type as string, listener)
				}

				listener.handler.apply(listener.scope, args)
			}
		}
	}

	/** Whether `listener` with specified type is being listening on. */
	hasListener(type: string, handler: Function, scope?: object): boolean {
		let listeners = this.eventListenerMap?.get(type as any)
		if (listeners) {
			for (let i = 0, len = listeners.length; i < len; i++) {
				let listener = listeners[i]
				if (listener.handler === handler && (!scope || listener.scope === scope)) {
					return true
				}
			}
		}

		return false
	}

	/** Whether have registered any type of listener. */
	hasListeners(): boolean {
		return this.eventListenerMap.keyCount() > 0
	}

	/** Whether have registered listener with type. */
	hasListenerType<T extends keyof E>(type: T): boolean {
		return this.eventListenerMap.hasKey(type as string) || false
	}

	/** Removes all the event listeners. */
	removeAllListeners() {
		this.eventListenerMap.clear()
	}
}