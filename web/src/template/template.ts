import {DIRECT_PART_CHANGE, FlatTemplateParts, getTemplatePartParameter, PartPositionType, Part, PartCallbackParameterMask, PartConnectedState, TemplatePart} from '../part'
import type {CompiledTemplateResult} from './template-result-compiled'


/** Identity of one retained template, independent of its physical nodes. */
export abstract class Template<M, C = unknown> implements Part {

	/** Creator of this instance. */
	readonly maker: M

	/** Original receiver for all bindings. */
	readonly context: C

	/** The ordered list of parts and positions emitted by the host compiler. */
	protected readonly parts?: FlatTemplateParts

	/**
	 * The template's connection state.
	 * A cached template can reconnect while a leave is pending.
	 */
	protected connectedState: PartConnectedState = PartConnectedState.Disconnected

	/** The leave promise for the current disconnection. Reconnecting invalidates it. */
	protected pendingDisconnect?: Promise<void>

	constructor(maker: M, context: C, parts?: FlatTemplateParts) {
		this.parts = parts
		this.maker = maker
		this.context = context
	}

	/** Whether this template can continue connecting its parts. */
	get connected(): boolean {
		return this.connectedState === PartConnectedState.Connected
	}

	/** Connects positioned parts in order until a callback disconnects their owner. */
	static connectParts(
		parts: FlatTemplateParts,
		param: PartCallbackParameterMask | 0,
		owner?: {readonly connected: boolean}
	) {
		for (let i = 0; i < parts.length; i += 2) {
			if (owner && !owner.connected) {
				break
			}

			let position = parts[i + 1] as PartPositionType | null
			if (position !== null) {
				let part = parts[i] as Part
				part.afterConnectCallback(getTemplatePartParameter(param, position))
			}
		}
	}

	/**
	 * Disconnects compiled parts or a live subtree
	 * and returns a promise if any leave is asynchronous.
	 */
	static disconnectParts(
		parts: FlatTemplateParts | IterableIterator<TemplatePart>,
		param: PartCallbackParameterMask | 0,
		owner?: Template<unknown>
	): Promise<void> | void {
		let pending: Promise<void>[] | undefined

		if ('next' in parts) {
			for (let entry of parts) {
				pending = Template.disconnectPart(entry[0], entry[1], param, pending)
			}
		}
		else {
			for (let i = 0; i < parts.length; i += 2) {
				
				// A leave callback can finish removing the owner before the next part is reached.
				if (owner && owner.connectedState === PartConnectedState.Disconnected) {
					break
				}

				let part = parts[i] as TemplatePart[0]
				let position = parts[i + 1] as TemplatePart[1]
				pending = Template.disconnectPart(part, position, param, pending)
			}
		}

		if (pending) {
			return Promise.all(pending).then(() => {})
		}
	}

	/**
	 * Disconnects a single part.
	 * The owner disposes receivers with a `null` position separately.
	 */
	private static disconnectPart(
		part: TemplatePart[0],
		position: TemplatePart[1],
		param: PartCallbackParameterMask | 0,
		pending: Promise<void>[] | undefined
	): Promise<void>[] | undefined {
		if (position !== null) {
			let promise = (part as Part).beforeDisconnectCallback(getTemplatePartParameter(param, position))
			if (promise) {
				(pending ??= []).push(promise)
			}
		}

		return pending
	}

	/**
	 * Called after connection.
	 * Reconnects retained parts once and invalidates any pending leave.
	 */
	afterConnectCallback(param: PartCallbackParameterMask | 0) {
		if (this.connected) {
			return
		}

		this.pendingDisconnect = undefined
		this.connectedState = PartConnectedState.Connected

		let parts = this.parts
		if (!parts) {
			return
		}

		try {
			Template.connectParts(parts, param, this)
		}
		catch (error) {
			this.connectedState = PartConnectedState.Disconnected
			throw error
		}
	}

	/**
	 * Called before disconnection.
	 * A repeated call can request immediate removal during an asynchronous leave.
	 */
	beforeDisconnectCallback(param: PartCallbackParameterMask | 0): Promise<void> | void {
		if (this.connectedState === PartConnectedState.Disconnected) {
			return
		}

		let promise = this.parts && Template.disconnectParts(this.parts, param, this)
		if (this.connectedState !== PartConnectedState.Connected) {
			return promise
		}

		if (promise) {
			return this.waitForDisconnect(promise)
		}

		this.connectedState = PartConnectedState.Disconnected
	}

	/** Completes the leave only if the template has not reconnected. */
	private waitForDisconnect(pending: Promise<void>) {
		this.connectedState = PartConnectedState.Disconnecting
		this.pendingDisconnect = pending

		let finish = () => {
			if (this.pendingDisconnect === pending) {
				this.pendingDisconnect = undefined
				this.connectedState = PartConnectedState.Disconnected
			}
		}

		pending.then(finish, finish)
		return pending
	}

	/** Starts a direct disconnection while the owner arranges removal of the nodes. */
	leave(): Promise<void> | void {
		return this.beforeDisconnectCallback(DIRECT_PART_CHANGE)
	}

	/** A different receiver needs new binding closures even for the same literal. */
	canUpdateBy(result: CompiledTemplateResult<M, readonly unknown[], C>): boolean {
		return this.maker === result.maker && this.context === result.context
	}
}
