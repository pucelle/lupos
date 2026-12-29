import type {Part, PartCallbackParameterMask} from '../part'


/** 
 * To manage a `<slot>` projection contents, can move it,
 * and manage the life cycle of the parts within the slot.
 */
export abstract class ProjectionPart<Outlet extends object> implements Part {

	/** Zero is a valid connection parameter. Null means the caller is disconnected. */
	private sourceParam: PartCallbackParameterMask | 0 | null = null

	/** A cached outlet may be replaced before its disconnect arrives. */
	private activeOutlet: Outlet | null = null

	/** Resume content already placed by the receiver. */
	afterConnectCallback(param: PartCallbackParameterMask | 0) {
		this.sourceParam = param

		if (this.activeOutlet) {
			this.connect(param)
		}
	}

	/** A later placement may carry its own flags when it is a direct insertion. */
	place(outlet: Outlet, param?: PartCallbackParameterMask | 0) {
		let placed = this.activeOutlet !== null
		this.activeOutlet = outlet

		if (!placed && this.sourceParam !== null) {
			this.connect(param ?? this.sourceParam)
		}
	}

	/** Ignore stale releases when another outlet has taken over the content. */
	release(param: PartCallbackParameterMask | 0, outlet = this.activeOutlet) {
		if (outlet && this.activeOutlet === outlet) {
			this.activeOutlet = null

			if (this.sourceParam !== null) {
				return this.disconnect(param)
			}
		}
	}

	/** Preserve placement across disconnection of the caller. */
	beforeDisconnectCallback(param: PartCallbackParameterMask | 0) {
		this.sourceParam = null

		if (this.activeOutlet) {
			return this.disconnect(param)
		}
	}

	/** Connect the supplied content with the flags of the active insertion. */
	protected abstract connect(param: PartCallbackParameterMask | 0): void

	/** Return any pending leave so the caller can wait for its children. */
	protected abstract disconnect(param: PartCallbackParameterMask | 0): Promise<void> | void
}
