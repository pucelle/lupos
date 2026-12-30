/** Represents a callback that accepts the arguments declared for an event. */
export type EventHandler = (...args: any[]) => unknown


/** Represents a stable event listener whose callback can change between template updates. */
export class EventBinding {

	/** The receiver of the original template expression. */
	private readonly context: unknown

	/** The current callback, or `null` or `undefined` when no callback is assigned. */
	handler: EventHandler | null | undefined

	constructor(context: unknown) {
		this.context = context
	}

	/** Forwards all event arguments to the current callback with its original receiver. */
	handle(...args: any[]): unknown {
		return this.handler?.apply(this.context, args)
	}
}
