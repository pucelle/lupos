import {disconnectParts, getTemplatePartParameter, Part, PartCallbackParameterMask, PartConnectedState, TemplatePart} from '../part'
import type {CompiledTemplateResult} from './template-result-compiled'


/** Identity of one retained template, independent of its physical nodes. */
export abstract class Template<M, C = unknown> implements Part {

	/** Creator of this instance. */
	readonly maker: M

	/** Original receiver for all bindings. */
	readonly context: C

	/** The single ordered list produced by the host compiler. */
	protected readonly parts?: readonly TemplatePart[]

	/** A cached instance may reconnect before the previous leave settles. */
	protected connectedState: PartConnectedState = PartConnectedState.Disconnected

	/** Only the latest leave may complete the current connection. */
	private pendingDisconnect?: Promise<void>

	constructor(maker: M, context: C, parts?: readonly TemplatePart[]) {
		this.parts = parts
		this.maker = maker
		this.context = context
	}

	/** Hosts can defer element-bound receivers to the individual attachment signal. */
	protected get lifecycleParts(): Iterable<TemplatePart> | undefined {
		return this.parts
	}

	/** Reconnect retained receivers once, cancelling ownership of any pending leave. */
	afterConnectCallback(param: PartCallbackParameterMask | 0) {
		if (this.connectedState === PartConnectedState.Connected) {
			return
		}

		this.pendingDisconnect = undefined
		this.connectedState = PartConnectedState.Connected

		let parts = this.lifecycleParts
		if (!parts) {
			return
		}

		try {
			for (let entry of parts) {
				if (this.connectedState !== PartConnectedState.Connected) {
					break
				}
				if (entry[1] !== null) {
					entry[0].afterConnectCallback(getTemplatePartParameter(param, entry[1]))
				}
			}
		}
		catch (error) {
			this.connectedState = PartConnectedState.Disconnected
			throw error
		}
	}

	/** A repeated disconnect can request immediate removal during an asynchronous leave. */
	beforeDisconnectCallback(param: PartCallbackParameterMask | 0): Promise<void> | void {
		if (this.connectedState === PartConnectedState.Disconnected) {
			return
		}

		let parts = this.lifecycleParts
		let pending = parts && disconnectParts(parts, param)
		if (this.connectedState === PartConnectedState.Disconnecting) {
			return pending
		}

		if (pending) {
			this.connectedState = PartConnectedState.Disconnecting
			this.pendingDisconnect = pending

			return pending.finally(() => {
				if (this.pendingDisconnect === pending) {
					this.pendingDisconnect = undefined
					this.connectedState = PartConnectedState.Disconnected
				}
			})
		}
		else {
			this.connectedState = PartConnectedState.Disconnected
		}
	}

	/** A different receiver needs new binding closures even for the same literal. */
	canUpdateBy(result: CompiledTemplateResult<M, readonly unknown[], C>) {
		return this.maker === result.maker && this.context === result.context
	}
}
