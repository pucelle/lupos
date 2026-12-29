import {type Part, PartCallbackParameterMask} from '../part'


/** A compiled assignment or callback receives its target on connection and null on release. */
export type RefCallback<T> = (value: T | null) => void


/** Shared lifetime for HTML and Paint element, component and binding references. */
export class RefBindingBase<T> implements Part {

	/** Template receiver for unbound methods. */
	protected readonly context: unknown

	/** Preserve the instance while a template is cached. */
	protected refValue: T | null = null

	/** Latest reference destination. */
	private callback?: RefCallback<T>

	/** Whether the destination can currently receive a value. */
	private connected = false

	/** Target previously published to this callback. */
	private published: T | null = null

	constructor(context: unknown) {
		this.context = context
	}

	/** Release a replaced callback before publishing to its successor. */
	update(callback: RefCallback<T>) {
		if (this.callback !== callback) {
			this.publish(null)
			this.callback = callback
			if (this.connected) {
				this.publish(this.refValue)
			}
		}
	}

	/** A conditional binding can be activated while its host stays connected. */
	setRefValue(value: T | null) {
		this.refValue = value
		if (this.connected) {
			this.publish(value)
		}
	}

	/** Restore a cached reference only once per connection. */
	afterConnectCallback(_param: PartCallbackParameterMask | 0) {
		this.connected = true
		this.publish(this.refValue)
	}

	/** Called before disconnection. Clears the reference only when its own binding disconnects. */
	beforeDisconnectCallback(param: PartCallbackParameterMask | 0) {
		if (param & PartCallbackParameterMask.FromOwnStateChange) {
			this.connected = false
			this.publish(null)
		}
	}

	/** Change state before invoking user code to allow synchronous disconnection. */
	private publish(value: T | null) {
		if (this.callback && this.published !== value) {
			this.published = value
			this.callback.call(this.context, value)
		}
	}
}
