/** Forward any payload declared by the target's event map. */
export type EventHandler = (...args: any[]) => unknown


/** Stable listener scope for a callback that can change between template updates. */
export class EventBinding {

	/** Original receiver of the template expression. */
	private readonly context: unknown

	/** Latest callback assigned by the template. */
	handler: EventHandler | null | undefined

	constructor(context: unknown) {
		this.context = context
	}

	/** Forward every argument, including component and gesture payloads. */
	handle(...args: any[]) {
		return this.handler?.apply(this.context, args)
	}
}
