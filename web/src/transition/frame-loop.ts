import {AnimationFrame} from '../utils'


/** Receives elapsed time or a frame delta in milliseconds. */
type FrameLoopCallback = (duration: number) => void


/** Repeated animation frames. */
export class FrameLoop<F extends FrameLoopCallback = FrameLoopCallback> {

	/** Creates a loop that reports positive milliseconds since the previous frame. */
	static fromDelta(fn: FrameLoopCallback): FrameLoop<FrameLoopCallback> {
		let loop = new FrameLoop(fn)
		loop.incremental = true

		return loop
	}

	/**
	 * Whether current time control has been canceled.
	 * Readonly outside.
	 */
	canceled: boolean = false

	/** The original function to call in each loop. */
	fn: F

	/** Animation frame id, `null` represents it's not exist. */
	protected id: any = null

	/** Whether each frame starts a new timing interval. */
	private incremental = false

	/** The origin of the current interval, in milliseconds. */
	private startTimestamp = 0

	/** Creates a loop that reports elapsed milliseconds since it started. */
	constructor(fn: F) {
		this.fn = fn
	}

	/** Whether frame loop is running. */
	get running(): boolean {
		return !!this.id
	}

	/** Restarts the loop. Elapsed-time callbacks receive an immediate initial zero. */
	reset() {
		if (this.id !== null) {
			AnimationFrame.cancel(this.id)
		}

		this.id = AnimationFrame.requestCurrent(this.onCurrentFrame.bind(this))
		this.canceled = false
		if (!this.incremental) {
			this.fn(0)
		}
	}

	/** Starts or restarts the loop with a fresh time origin. */
	start() {
		this.reset()
	}

	/** Establishes a time origin on the first frame after starting or restarting. */
	private onCurrentFrame(timestamp: number) {
		this.startTimestamp = timestamp
		this.id = AnimationFrame.requestNext(this.onFrame.bind(this))
	}

	/** Reports elapsed time or the interval since the previous frame. */
	private onFrame(timestamp: number) {

		// Schedule first so the callback can cancel the next frame.
		this.id = AnimationFrame.requestNext(this.onFrame.bind(this))

		let duration = timestamp - this.startTimestamp

		if (this.incremental) {
			this.startTimestamp = timestamp
			
			if (duration <= 0) {
				return
			}
		}

		this.fn(duration)
	}

	/** Just restart animation frame. */
	flush() {
		this.reset()
	}

	/** Cancel animation frame. */
	cancel() {
		if (this.id !== null) {
			AnimationFrame.cancel(this.id)
			this.id = null
		}

		this.canceled = true
	}
}
