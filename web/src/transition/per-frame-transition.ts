import {EasingFunction, PerFrameTransitionEasingName, getEasingFunction} from './easing'
import {makeMixer} from './mixer'
import {EventFirer} from '../events/event-firer'
import {FrameLoop} from './frame-loop'
import {Mixer, TransitionAbleValue} from './types'


/** Transition events. */
export interface PerFrameTransitionEvents<T> {

	/** On each time progress got update. */
	'progress': (value: T, progress: number) => void

	/** After begin to play transition. */
	'started': () => void

	/** After continue to play transition. */
	'continued': () => void

	/** After transition was cancelled. */
	'cancelled': () => void

	/** After transition become finished. */
	'finished': () => void

	/** After transition end. */
	'ended': (finish: boolean) => void
}


/** Transition options. */
export interface PerFrameTransitionOptions {

	/**
	 * Specifies default transition duration in milliseconds.
	 * Default value is `200`.
	 */
	duration?: number

	/**
	 * Specifies default transition easing type.
	 * Default value is `ease-out-quad`.
	 */
	easing?: PerFrameTransitionEasingName

	/** Transition delay in milliseconds. */
	delay?: number
}


/** Default duration, easing, and delay for per-frame transitions. */
const DEFAULT_PER_FRAME_TRANSITION_OPTIONS: Required<PerFrameTransitionOptions> = {
	duration: 200,
	easing: 'ease-out-quad',
	delay: 0,
}


/** Transition between start and end values per frame. */
export class PerFrameTransition<T extends TransitionAbleValue = any> extends EventFirer<PerFrameTransitionEvents<T>> {

	/** Default transition options. */
	static DefaultOptions: Required<PerFrameTransitionOptions> = DEFAULT_PER_FRAME_TRANSITION_OPTIONS


	/** Calculated easing function. */
	private easingFn: EasingFunction | null = null

	/** Options after fulfilled default values. */
	private options: Required<PerFrameTransitionOptions>

	/** The pending start of an automatically driven transition. */
	private delayTimeout: ReturnType<typeof setTimeout> | null = null

	/** Animation frame loop. */
	private frameLoop: FrameLoop | null

	/** An externally driven clock supplies elapsed milliseconds including delay. */
	private manualStarted = false

	/** The active run, cleared before its completion listeners run. */
	private completion: PromiseWithResolvers<boolean> | null = null

	/** Help to mix values. */
	private mixer: Mixer<T> | null = null

	/** A replaceable onprogress handler. */
	private onprogress: ((value: T, progress: number) => void) | null = null

	/**
	 * Start value.
	 * Readonly outside.
	 */
	startValue: T | null = null

	/**
	 * End value.
	 * Readonly outside.
	 */
	endValue: T | null = null

	/**
	 * Current value.
	 * Readonly outside.
	 */
	currentValue: T | null = null

	/**
	 * Current transition progress, betweens `0~1`,
	 * before easing mapped.
	 * Readonly outside.
	 */
	progress: number = 0

	constructor(options: PerFrameTransitionOptions = {}, manual = false) {
		super()
		this.options = {...DEFAULT_PER_FRAME_TRANSITION_OPTIONS, ...options}
		this.frameLoop = manual ? null : new FrameLoop(this.onFrameLoop.bind(this))
		this.easingFn = getEasingFunction(this.options.easing)
	}

	/** Whether transition is playing, or will run. */
	get running(): boolean {
		return !!this.completion
	}

	/**
	 * Update transition options.
	 * Return whether any option has changed.
	 */
	assignOptions(options: Partial<PerFrameTransitionOptions> = {}): boolean {
		let changed = false

		for (let [key, value] of Object.entries(options) as Iterable<[keyof PerFrameTransitionOptions, any]>) {
			if (this.options[key] !== value) {
				(this.options as any)[key] = value as any
				changed = true
			}
		}

		if (changed) {
			this.easingFn = getEasingFunction(this.options.easing)
		}

		return changed
	}

	/**
	 * Be resolved after transition end.
	 * Resolve parameter is whether transition finished.
	 * If is not playing, resolved by `true`.
	 */
	async untilEnd(): Promise<boolean> {
		return this.completion?.promise ?? true
	}

	/**
	 * Set play from values.
	 * Only cancel current transition and update start values.
	 * Returns `this`.
	 */
	setFrom(startValue: T): this {
		this.cancel()
		this.startValue = startValue
		this.currentValue = startValue

		return this
	}

	/**
	 * Play from start value to current value.
	 * Returns a promise which will be resolved after transition end.
	 * Work only when current value has been set before.
	 * After transition ended, will persist current state.
	 */
	playFrom(startValue: T, onprogress: ((value: T, progress: number) => void) | null = null): Promise<boolean> {
		if (this.currentValue === null) {
			throw new Error(`Must call "setFrom" or "playBetween" firstly!`)
		}

		return this.play(startValue, this.currentValue, onprogress, this.currentValue)
	}

	/**
	 * Play from current value to end value.
	 * Returns a promise which will be resolved after transition end.
	 * Work only when start value has been set before.
	 * After transition ended, will persist current state.
	 */
	playTo(endValue: T, onprogress: ((value: T, progress: number) => void) | null = null): Promise<boolean> {
		if (this.currentValue === null) {
			throw new Error(`Must call "playFrom" or "playBetween" firstly!`)
		}

		return this.play(this.currentValue, endValue, onprogress)
	}

	/**
	 * Play between from and to values.
	 * Returns a promise which will be resolved after transition end.
	 * After transition end, will persist end state.
	 */
	playBetween(startValue: T, endValue: T, onprogress: ((value: T, progress: number) => void) | null = null): Promise<boolean> {
		return this.play(startValue, endValue, onprogress)
	}

	/** Starts a run unless cancellation listeners already started another one. */
	private play(
		start: T,
		end: T,
		onprogress: ((value: T, progress: number) => void) | null,
		current = start
	): Promise<boolean> {
		this.cancel()
		if (this.running) {
			return Promise.resolve(false)
		}

		this.startValue = start
		this.endValue = end
		this.currentValue = current
		this.progress = 0
		this.mixer = makeMixer(start, end)
		this.onprogress = onprogress

		let completion = this.completion = Promise.withResolvers<boolean>()

		if (this.frameLoop) {
			this.delayTimeout = setTimeout(this.startTransition.bind(this), this.options.delay)
		}
		else {
			this.manualStarted = false
		}

		this.fire('started')
		return completion.promise
	}

	/** Starts automatic playback when the delay expires. */
	private startTransition() {
		this.delayTimeout = null
		this.frameLoop?.start()
	}

	/** Advance an externally driven transition from the beginning of its delay. */
	advance(elapsed: number) {
		if (this.frameLoop || !this.running || elapsed < this.options.delay) {
			return
		}

		this.manualStarted = true
		this.onFrameLoop(elapsed - this.options.delay)
	}

	/** Whether playback has reached its active interval. */
	get playing(): boolean {
		return this.running && (this.frameLoop?.running ?? this.manualStarted)
	}

	/** On each animation frame. */
	private onFrameLoop(duration: number) {
		let x = this.options.duration <= 0 ? 1 : linearStep(duration, 0, this.options.duration)
		this.onProgress(x)
	}

	/** Applies a frame and finishes only the run that produced it. */
	private onProgress(x: number) {
		let completion = this.completion
		this.progress = x
		this.currentValue = this.mixer!(this.easingFn!(x))
		this.onprogress?.(this.currentValue, x)

		if (completion === this.completion && this.hasListeners()) {
			this.fire('progress', this.currentValue, x)
		}

		if (x === 1 && completion === this.completion) {
			this.end(true)
		}
	}

	/** Applies the final frame immediately. */
	finish() {
		if (this.running && this.progress !== 1) {
			this.onProgress(1)
		}
	}

	/** Stops playback at the current value. */
	cancel() {
		if (this.running) {
			this.end(false)
		}
	}

	/** Settles the current run before listeners can start another. */
	private end(finish: boolean) {
		if (this.delayTimeout !== null) {
			clearTimeout(this.delayTimeout)
			this.delayTimeout = null
		}

		this.frameLoop?.cancel()
		this.completion!.resolve(finish)
		this.completion = null
		this.mixer = null
		this.onprogress = null

		this.fire(finish ? 'finished' : 'cancelled')
		this.fire('ended', finish)
	}
}


/**
 * Returns a value betweens 0~1 which represent the rate of number x inside range `min` and `max`.
 * Get a rate that indicates the rate of `max` value to mix.
 */
function linearStep(x: number, min: number, max: number): number {
	if (x <= min) {
		return 0
	}

	if (x >= max) {
		return 1
	}

	x = (x - min) / (max - min) || 0

	return x
}
