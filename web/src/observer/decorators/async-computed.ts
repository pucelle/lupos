import {beginTrack, DependencyTracker, endTrack, untrack} from '../dependency-tracker'
import {UpdateQueue} from '../../queue/update-queue'
import {makeObserverIID} from './order'
import {Updatable} from '../../types'


const enum AsyncComputedValueState {
	Initial,
	Loading,
	Fresh,
}


export interface AsyncComputedOptions<S = any> {

	/** 
	 * If specified `continuous` as `true`, will not reset and keep the value continuous.
	 * `false` by default.
	 */
	continuous?: boolean

	/** 
	 * When continuous, only same keyed content will reuse.
	 * Set this implies continuous.
	 */
	key?: (this: S) => string | number
}


/** 
 * Make a similar computed getter from a async getter function.
 * and automatically re-computing the value after any dependency changed.
 * 
 * Note: it gets updated in initialization order of all effectors / computers / watchers.
 */
export class AsyncComputed<V = any> implements Updatable {

	/** Make a quick getter by a getter function. */
	static getter<V>(getter: () => V | Promise<V>, scope?: any, options?: AsyncComputedOptions): () => V | undefined {
		let computer = new AsyncComputed(getter, undefined, scope, options)

		return () => {
			return computer.get()
		}
	}


	readonly iid

	private getter: () => V | Promise<V>
	private onReset: (() => void) | undefined
	private scope?: any
	private options: AsyncComputedOptions
	private promise: Promise<void> | undefined

	/** Releases the current server render when this request settles or becomes obsolete. */
	private release?: () => void

	private value: V | undefined = undefined
	private valueState: AsyncComputedValueState = AsyncComputedValueState.Initial
	private valueAtKey: string | number | undefined = undefined
	private tracker: DependencyTracker | null = null
	private trackerSnapshot: any[] | null = null

	/** Standalone getters track from their first read until explicitly disconnected. */
	private connected = true

	/** By default when next async request send, will reset current value to `undefined`. */
	constructor(getter: () => V | Promise<V>, onReset?: () => void, scope?: any, options?: AsyncComputedOptions) {
		this.getter = scope ? getter.bind(scope) : getter
		this.onReset = onReset && scope ? onReset.bind(scope) : onReset
		this.scope = scope
		this.options = options ?? {}
		this.iid = makeObserverIID(scope?.iid)
	}

	connect() {
		this.connected = true
		this.willUpdate()
	}

	disconnect() {
		this.connected = false
		this.releaseWait()
		this.tracker?.remove()
	}

	willUpdate() {
		if (!this.connected) {
			return
		}

		// Here doesn't reset value immediately after dependency get changed,
		// but update them in the same order with effectors and watchers.

		// This means you can still get old value after any dependency changes,
		// before next time update.

		UpdateQueue.enqueue(this)
	}

	update(): void | Promise<void> {
		if (!this.connected) {
			return
		}

		// For the update, it only reset state,
		// and the final state will be computed when required.
		if (this.shouldUpdate()) {
			this.valueState = AsyncComputedValueState.Initial
			this.onReset?.()
			
			// Not like `@computed`, it begins to compute new value immediately.
			return this.updateValue()
		}

		// Restore tracker dependencies watching.
		else {
			if (!this.tracker!.tracking) {
				this.tracker!.apply()
			}

			this.trackRequest()
		}
	}

	/** Returns whether have changed and need to update. */
	private shouldUpdate(): boolean {
		if (this.valueState >= AsyncComputedValueState.Loading && this.trackerSnapshot) {
			return this.tracker!.compareSnapshot(this.trackerSnapshot)
		}
		else {
			return true
		}
	}

	/** Replaces any pending request, including when the getter returns a cached value. */
	protected updateValue(): Promise<void> | void {
		this.releaseWait()
		this.promise = undefined
		this.valueState = AsyncComputedValueState.Loading
		this.tracker = beginTrack(this)

		let meetsError = false

		try {
			let result = this.getter()
			let key = this.options.key?.call(this.scope)

			if (result instanceof Promise) {
				if (!(this.options.continuous || this.options.key) || key !== this.valueAtKey) {
					this.value = undefined
				}

				let pending = result.then(value => {
					if (this.promise !== pending) {
						return
					}

					this.finishRequest()

					// The key can change before its queued refresh starts.
					if (key !== this.options.key?.call(this.scope)) {
						this.valueState = AsyncComputedValueState.Initial
						return
					}

					this.value = value
					this.valueAtKey = key
					this.onReset?.()
				}).catch(err => {
					if (this.promise === pending) {
						this.finishRequest()
					}
					console.error(err)
				})

				this.promise = pending
				this.trackRequest()
			}
			else {
				this.valueState = AsyncComputedValueState.Fresh
				this.value = result
				this.valueAtKey = key
			}
		}
		catch (err) {
			this.valueState = AsyncComputedValueState.Fresh
			this.value = undefined
			meetsError = true
			console.error(err)
		}

		endTrack(meetsError || !this.connected)
		this.trackerSnapshot = this.tracker.makeSnapshot()

		// Server renders wait on the releasable request instead of the underlying promise.
		if (this.connected && !this.release) {
			return this.promise
		}
	}

	/** Marks the current request as complete. */
	private finishRequest() {
		this.promise = undefined
		this.valueState = AsyncComputedValueState.Fresh
		this.releaseWait()
	}

	/** Stops waiting without cancelling a request that can still supply a cached value. */
	private releaseWait() {
		this.release?.()
		this.release = undefined
	}

	/** Includes an existing request in the render that reads or reconnects it. */
	private trackRequest() {
		if (this.connected && this.promise) {
			this.release ??= UpdateQueue.beginAsyncUpdate()
		}
	}

	/** Returns the latest value while a pending request settles. */
	get(): V | undefined {
		if (this.valueState === AsyncComputedValueState.Initial) {
			this.updateValue()
		}
		else if (this.promise) {
			this.trackRequest()
		}

		return this.value
	}

	clear() {
		this.releaseWait()
		untrack(this)
	}
}
