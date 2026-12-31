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
	private value: V | undefined = undefined
	private valueState: AsyncComputedValueState = AsyncComputedValueState.Initial
	private valueAtKey: string | number | undefined = undefined
	private tracker: DependencyTracker | null = null
	private trackerSnapshot: any[] | null = null
	private connected: boolean = false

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
		else if (!this.tracker!.tracking) {
			this.tracker!.apply()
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

				// Note for `continuous` mode, even the value persist still,
				// will also cause those which depend on it to get updated.
				let pending = result.then(value => {
					if (this.promise === pending) {
						this.promise = undefined
						this.valueState = AsyncComputedValueState.Fresh
						this.value = value
						this.valueAtKey = this.options.key?.call(this.scope)
						this.onReset?.()
					}
				}).catch(err => {
					if (this.promise === pending) {
						this.promise = undefined
						this.valueState = AsyncComputedValueState.Fresh
					}
					console.error(err)
				})

				this.promise = pending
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

		endTrack(meetsError)
		this.trackerSnapshot = this.tracker.makeSnapshot()
		return this.promise
	}

	/** If not connected, will always get old value. */
	get(): V | undefined {
		if (this.valueState === AsyncComputedValueState.Initial) {
			this.updateValue()
		}

		return this.value
	}

	clear() {
		untrack(this)
	}
}
