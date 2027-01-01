import {runTracked, untrack} from '../dependency-tracker'
import {UpdateQueue} from '../../queue'
import {makeObserverIID} from './order'
import {Updatable} from '../../types'


export interface WatchOptions {

	/** If need to unwatch after first time calls callback. */
	once: boolean

	/** Whether calls callback immediately. */
	immediate: boolean

	/** Stops when the value is truthy, or all values are truthy for a multi-watcher. */
	untilTrue: boolean
}


const DEFAULT_WATCH_OPTIONS: WatchOptions = {
	once: false,
	immediate: false,
	untilTrue: false,
}


/** Calls a callback when the tracked value changes. */
export class Watcher<V = any> implements Updatable {

	readonly iid

	private getter: () => V
	private callback: (value: V, oldValue: V | undefined) => void | Promise<void>
	private options: WatchOptions
	private value: V | undefined = undefined
	private valueAssigned: boolean = false
	private connected: boolean = false

	/** Whether a stop condition permanently ended this watcher. */
	private stopped = false

	constructor(getter: () => V, callback: (value: V, oldValue: V | undefined) => void, scope?: any, options?: Partial<WatchOptions>) {
		this.getter = scope ? getter.bind(scope) : getter
		this.callback = scope ? callback.bind(scope) : callback
		this.options = options ? {...DEFAULT_WATCH_OPTIONS, ...options} : DEFAULT_WATCH_OPTIONS
		this.iid = makeObserverIID(scope?.iid)
	}

	connect() {
		if (!this.stopped) {
			this.connected = true
			this.willUpdate()
		}
	}

	disconnect() {
		this.connected = false
		untrack(this)
	}

	willUpdate() {
		if (!this.connected) {
			return
		}

		UpdateQueue.enqueue(this)
	}

	/** Returns any asynchronous callback work to the update queue. */
	update(): void | Promise<void> {
		if (!this.connected) {
			return
		}

		let value: V
		
		try {
			value = runTracked(this, this.getter)
		}
		catch (error) {
			console.error(error)
			return
		}

		// The getter can disconnect its owner before runTracked commits its reads.
		if (!this.connected) {
			untrack(this)
			return
		}

		let previous = this.value
		let notify = this.valueAssigned ? this.changed(value, previous!) : this.options.immediate
		this.value = value
		this.valueAssigned = true

		if ((notify && this.options.once) || (this.options.untilTrue && this.isTruthy(value))) {
			this.stopped = true
			this.disconnect()
		}

		if (notify) {
			return this.callback(value, previous)
		}
	}

	/** Whether the next value requires a callback. */
	protected changed(value: V, previous: V): boolean {
		return value !== previous
	}

	/** Whether the stop condition has been met. */
	protected isTruthy(value: V): boolean {
		return !!value
	}

	clear() {
		untrack(this)
	}
}


/** Represents the getter for each value in a watched tuple. */
type InferValueGetters<V extends any[]> = {[K in keyof V]: () => V[K]}


/** Watches several getters together and compares their values individually. */
export class MultiWatcher<V extends any[] = any> extends Watcher<V> {

	constructor(
		getters: InferValueGetters<V>,
		callback: (values: V, oldValues: V | undefined) => void,
		scope?: any,
		options?: Partial<WatchOptions>
	) {
		super(() => getters.map(getter => getter.call(scope)) as V, callback, scope, options)
	}

	/** Whether any getter returned a different value. */
	protected override changed(values: V, previous: V): boolean {
		return values.length !== previous.length || values.some((value, i) => value !== previous[i])
	}

	/** Stops once every watched value is truthy. */
	protected override isTruthy(values: V): boolean {
		return values.every(Boolean)
	}
}
