import {Part, PartCallbackParameterMask, PartConnectedState} from '../part'
import type {Binding} from '../bindings'


/** Which changes of connection play an effect. */
export type TransitionPhase = 'both' | 'enter' | 'leave' | 'none'

/** Policy independent of the animation target. */
export interface TransitionOptions {
	/** Respond to insertion and removal of ancestors too. */
	global?: boolean

	/** Restrict playback to one phase. */
	phase?: TransitionPhase
}


/** Resolve frame properties only after the host has completed placement. */
export type TransitionPropertiesGetter<E, O, P> = (
	el: E, options: O, phase: 'enter' | 'leave'
) => P | null | Promise<P | null>


/** A reusable effect definition with the options captured at its call site. */
export class TransitionResult<E, O, P> {

	/** Create a lightweight factory without starting playback. */
	static define<E, O, P>(getter: TransitionPropertiesGetter<E, O, P>): (options?: O) => TransitionResult<E, O, P> {
		return (options?: O) => new TransitionResult(getter, options)
	}

	/** Host-specific frame preparation. */
	readonly getter: TransitionPropertiesGetter<E, O, P>

	/** Original effect parameters. */
	readonly options: O

	constructor(getter: TransitionPropertiesGetter<E, O, P>, options: O = {} as O) {
		this.getter = getter
		this.options = options
	}
}


/** A binding can read fresh parameters immediately before leaving. */
type Input<R> = R | null | (() => R | null)


/** Host playback API used by both HTML and paint parts. */
interface Playback<R> {
	enter(result: R): Promise<boolean>
	leave(result: R): Promise<boolean>
	cancel(): void
}


/** Share local/global selection and interruptible Part disconnection across hosts. */
export abstract class TransitionBindingBase<R> implements Binding, Part {

	/** Host-specific playback controller. */
	protected abstract transition: Playback<R>

	/** Most recent input, evaluated once per phase. */
	private result: Input<R> = null

	/** Binding policy. */
	private global: boolean
	private phase: TransitionPhase

	/** A stale leave cannot mark a reconnected binding disconnected. */
	protected state = PartConnectedState.Disconnected
	private pending?: Promise<void>

	constructor(modifiers?: readonly string[] | null) {
		this.global = !!modifiers?.includes('global')
		this.phase = modifiers?.includes('enter') ? 'enter' : modifiers?.includes('leave') ? 'leave' : 'both'
	}

	/** Updating parameters alone does not replay an effect. */
	update(result: Input<R>, options?: TransitionOptions) {
		this.result = result
		this.global = options?.global ?? this.global
		this.phase = options?.phase ?? this.phase
		if (!result) {
			this.cancel()
		}
	}

	/** Immediate moves bypass even global transitions. */
	protected accepts(param: PartCallbackParameterMask | 0, phase: 'enter' | 'leave'): boolean {
		return !(param & PartCallbackParameterMask.MoveImmediately)
			&& (this.global || !!(param & PartCallbackParameterMask.AsDirectNode))
			&& (this.phase === phase || this.phase === 'both')
	}

	/** Reconnection interrupts an outstanding leave. */
	afterConnectCallback(param: PartCallbackParameterMask | 0) {
		if (this.state === PartConnectedState.Connected) {
			return
		}

		this.pending = undefined
		this.state = PartConnectedState.Connected
		if (!this.accepts(param, 'enter') || !this.enter()) {
			this.cancel()
		}
	}

	/** Return the same wait on repeated requests, preserving synchronous removal when idle. */
	beforeDisconnectCallback(param: PartCallbackParameterMask | 0): Promise<void> | void {
		if (this.state === PartConnectedState.Disconnected) {
			return
		}

		if (this.accepts(param, 'leave')) {
			if (this.pending) {
				return this.pending
			}

			let playing = this.leave()
			if (playing) {
				this.state = PartConnectedState.Disconnecting
				let pending = this.pending = playing.then(() => {
					if (this.pending === pending) {
						this.pending = undefined
						this.state = PartConnectedState.Disconnected
					}
				})
				return pending
			}
		}

		this.pending = undefined
		this.state = PartConnectedState.Disconnected
		this.cancel()
	}

	/** Cancel the active phase. */
	cancel() {
		this.transition.cancel()
	}

	/** Evaluate the latest definition for entry. */
	enter(): Promise<boolean> | undefined {
		return this.play('enter')
	}

	/** Evaluate the latest definition for removal. */
	leave(): Promise<boolean> | undefined {
		return this.play('leave')
	}

	/** Hosts can skip animation without creating a disconnect promise. */
	protected play(phase: 'enter' | 'leave'): Promise<boolean> | undefined {
		let result = typeof this.result === 'function' ? (this.result as () => R | null)() : this.result
		return result ? this.transition[phase](result) : undefined
	}
}
