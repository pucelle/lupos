import {FlatTemplateParts, getTemplatePartParameter, PartPositionType, Part, PartCallbackParameterMask, PartConnectedState, TemplatePart} from '../part'
import type {CompiledTemplateResult} from './template-result-compiled'


/** Identity of one retained template, independent of its physical nodes. */
export abstract class Template<M, C = unknown> implements Part {

	/** Creator of this instance. */
	readonly maker: M

	/** Original receiver for all bindings. */
	readonly context: C

	/** The single ordered list produced by the host compiler. */
	protected readonly parts?: FlatTemplateParts

	/** A cached instance may reconnect before the previous leave settles. */
	protected connectedState: PartConnectedState = PartConnectedState.Disconnected

	/** Only the latest leave may complete the current connection. */
	private pendingDisconnect?: Promise<void>

	constructor(maker: M, context: C, parts?: FlatTemplateParts) {
		this.parts = parts
		this.maker = maker
		this.context = context
	}

	/** Reconnect positioned parts, stopping if a callback disconnects their owner. */
	static connectParts(
		parts: FlatTemplateParts,
		param: PartCallbackParameterMask | 0,
		owner?: Template<unknown>
	) {
		for (let i = 0; i < parts.length; i += 2) {
			if (owner && owner.connectedState !== PartConnectedState.Connected) {
				break
			}

			let position = parts[i + 1] as PartPositionType | null
			if (position !== null) {
				let part = parts[i] as Part
				part.afterConnectCallback(getTemplatePartParameter(param, position))
			}
		}
	}

	/** Release compiled parts or a live subtree, waiting only for asynchronous leaves. */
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
				
				// A leave callback can finish physical removal before the next receiver.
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

	/** A null position reserves permanent cleanup for the owner. */
	private static disconnectPart(
		part: TemplatePart[0],
		position: TemplatePart[1],
		param: PartCallbackParameterMask | 0,
		pending: Promise<void>[] | undefined
	) {
		if (position !== null) {
			let promise = (part as Part).beforeDisconnectCallback(getTemplatePartParameter(param, position))
			if (promise) {
				(pending ??= []).push(promise)
			}
		}

		return pending
	}

	/** Reconnect retained receivers once, cancelling ownership of any pending leave. */
	afterConnectCallback(param: PartCallbackParameterMask | 0) {
		if (this.connectedState === PartConnectedState.Connected) {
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

	/** A repeated disconnect can request immediate removal during an asynchronous leave. */
	beforeDisconnectCallback(param: PartCallbackParameterMask | 0): Promise<void> | void {
		if (this.connectedState === PartConnectedState.Disconnected) {
			return
		}

		let pending = this.parts && Template.disconnectParts(this.parts, param, this)
		if (this.connectedState !== PartConnectedState.Connected) {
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
