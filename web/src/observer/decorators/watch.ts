import {beginTrack, endTrack, untrack} from '../dependency-tracker'
import {UpdateQueue} from '../../queue'
import {makeObserverIID} from './order'
import {Updatable} from '../../types'


export interface WatchOptions {

	/** If need to unwatch after first time calls callback. */
	once: boolean

	/** Whether calls callback immediately. */
	immediate: boolean

	/** 
	 * If specified, stop watching when watching value becomes true like.
	 * Note it can still be re-connected.
	 */
	untilTrue: boolean
}


const DEFAULT_WATCH_OPTIONS: WatchOptions = {
	once: false,
	immediate: false,
	untilTrue: false,
}


/** 
 * Watch returned value of `getter` and calls `callback` after the value becomes changed.
 * 
 * If wanting to watch several values, can use `MultipleWatcher`,
 * but note `MultipleWatcher` accepts no option.
 * 
 * Note: it gets updated in initialization order of all effectors / computers / watchers.
 */
export class Watcher<V = any> implements Updatable {

	readonly iid

	private getter: () => V
	private callback: (value: V, oldValue: V | undefined) => void | Promise<void>
	private options: WatchOptions
	private value: V | undefined = undefined
	private valueAssigned: boolean = false
	private connected: boolean = false

	constructor(getter: () => V, callback: (value: V, oldValue: V | undefined) => void, scope?: any, options?: Partial<WatchOptions>) {
		this.getter = scope ? getter.bind(scope) : getter
		this.callback = scope ? callback.bind(scope) : callback
		this.options = options ? {...DEFAULT_WATCH_OPTIONS, ...options} : DEFAULT_WATCH_OPTIONS
		this.iid = makeObserverIID(scope?.iid)
	}

	connect() {
		this.connected = true
		this.willUpdate()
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

	update(): any {
		if (!this.connected) {
			return
		}

		let value: V
		let meetsError = false
		let result: any

		try {
			beginTrack(this)
			value = this.getter()
		}
		catch (err) {
			meetsError = true
			console.error(err)
		}
		
		endTrack(meetsError)

		let shouldCallback = this.valueAssigned && value! !== this.value
			|| !this.valueAssigned && this.options.immediate

		if (shouldCallback) {
			result = this.callback(value!, this.value)
		}

		this.value = value!
		this.valueAssigned = true

		if (shouldCallback && this.options.once) {
			this.clear()
		}
		else if (this.options.untilTrue && value!) {
			this.clear()
		}

		return result
	}

	clear() {
		untrack(this)
	}
}


/** Infer getters by value list. */
type InferValueGetters<V extends any[]> = {[K in keyof V]: () => V[K]}

/** 
 * Watch returned values of `getters` and calls `callback` after any of values become changed.
 * Normally use it to process the decoration of `@watchMulti.`
 * 
 * Note: it gets updated in initialization order of all effectors / computers / watchers.
 */
export class MultiWatcher<V extends any[] = any> implements Updatable {

	readonly iid

	private getters: InferValueGetters<V>
	private callback: (values: V, oldValues: V | undefined) => void
	private options: WatchOptions
	private values: V | undefined = undefined
	private connected: boolean = false

	constructor(getters: InferValueGetters<V>, callback: (values: V, oldValues: V | undefined) => void, scope?: any, options?: Partial<WatchOptions>) {
		this.getters = scope ? getters.map(getter => getter.bind(scope)) as InferValueGetters<V> : getters
		this.callback = scope ? callback.bind(scope) : callback
		this.options = options ? {...DEFAULT_WATCH_OPTIONS, ...options} : DEFAULT_WATCH_OPTIONS
		this.iid = makeObserverIID(scope?.iid)
	}

	connect() {
		this.connected = true
		this.willUpdate()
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

	update() {
		if (!this.connected) {
			return
		}
		
		let values: V
		let meetsError = false

		try {
			beginTrack(this)
			values = this.getters.map(getter => getter()) as V
		}
		catch (err) {
			meetsError = true
			console.error(err)
		}

		endTrack(meetsError)

		if (values!) {
			let shouldCallback = this.values && values! && !this.compare(values, this.values!)
				|| !this.values && this.options.immediate

			if (shouldCallback) {
				this.callback(values!, this.values)
			}
			
			this.values = values
		}
	}

	/** Returns whether each value is same. */
	private compare(values1: V, values2: V): boolean {
		for (let i = 0; i < values1.length; i++) {
			if (values1[i] !== values2[i]) {
				return false
			}
		}

		return true
	}

	clear() {
		untrack(this)
	}
}