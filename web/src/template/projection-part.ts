import type {Part, PartCallbackParameterMask} from '../part'


/**
 * Represents caller-owned content that connects when its source is connected
 * and a receiver has placed it in an outlet.
 */
export abstract class ProjectionPart<Outlet extends object> implements Part {

	/** The source's connection flags, or `null` when disconnected. A value of `0` is valid. */
	private sourceParam: PartCallbackParameterMask | 0 | null = null

	/**
	 * The outlet currently hosting the content.
	 * A cached outlet can be replaced before it disconnects.
	 */
	private activeOutlet: Outlet | null = null

	/** Whether the caller is connected and a receiving outlet is active. */
	get connected(): boolean {
		return this.sourceParam !== null && this.activeOutlet !== null
	}

	/** Called when the source connects. Resumes content already placed in an outlet. */
	afterConnectCallback(param: PartCallbackParameterMask | 0) {
		this.sourceParam = param

		if (this.activeOutlet) {
			this.connect(param)
		}
	}

	/** Places content in an outlet. A direct insertion can supply its own connection flags. */
	place(outlet: Outlet, param?: PartCallbackParameterMask | 0) {
		let placed = this.activeOutlet !== null
		this.activeOutlet = outlet

		if (!placed && this.sourceParam !== null) {
			this.connect(param ?? this.sourceParam)
		}
	}

	/** Releases content only if the requesting outlet still hosts it. */
	release(param: PartCallbackParameterMask | 0, outlet = this.activeOutlet): Promise<void> | void {
		if (outlet && this.activeOutlet === outlet) {
			this.activeOutlet = null

			if (this.sourceParam !== null) {
				return this.disconnect(param)
			}
		}
	}

	/** Called before the source disconnects. Preserves the outlet for reconnection. */
	beforeDisconnectCallback(param: PartCallbackParameterMask | 0): Promise<void> | void {
		this.sourceParam = null

		if (this.activeOutlet) {
			return this.disconnect(param)
		}
	}

	/** Connects the supplied content with the flags of the active insertion. */
	protected abstract connect(param: PartCallbackParameterMask | 0): void

	/** Disconnects the supplied content and returns any pending leave so the caller can wait for it. */
	protected abstract disconnect(param: PartCallbackParameterMask | 0): Promise<void> | void
}
