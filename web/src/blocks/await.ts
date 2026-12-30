import {UpdateQueue} from '../queue'
import type {Updatable} from '../types'
import {getIncrementalId} from '../utils/iid'


/** A promise retains only this detachable reference to its owner. */
interface AwaitRequest<T> {

	/** Cleared on settlement or replacement. */
	target?: AwaitBlock<T>

	/** The latest fallback inputs while the promise is pending. */
	fallback?: T

	/** Whether the initial wait for a fast resolution has finished. */
	ready?: boolean
}


/** Requests created in the same turn share one fallback deadline. */
let fallbacks: AwaitRequest<any>[] = []


/** Tracks one promise across replacements, temporary disconnection and slot reuse. */
export class AwaitBlock<T> implements Updatable {

	/** The current input, including an already fulfilled promise. */
	private source: Promise<T> | null = null

	/** The pending subscription. */
	private request?: AwaitRequest<T>

	/** Releases the active render scope independently of the original promise. */
	private release?: () => void

	/** Whether the host can display content. */
	private connected = false

	/** A result waiting for reconnection or a queued update. */
	private result?: {value: T} | {error: unknown}

	/** Orders settled results after the enclosing component. */
	readonly iid = getIncrementalId()

	/** Displays the fallback or resolved content. */
	private readonly resolved: (value: T) => void

	/** Reports an active failure through the host. */
	private readonly rejected: (error: unknown) => void

	constructor(resolved: (value: T) => void, rejected: (error: unknown) => void) {
		this.resolved = resolved
		this.rejected = rejected
	}

	/** The current promise, retained for positional slot reuse. */
	get promise() {
		return this.source
	}

	/** The identity of the pending request, including across A to B to A replacement. */
	get pending(): object | undefined {
		return this.request
	}

	/** Updates the slot without restarting a retained request. */
	render(promise: Promise<T>, connected = true, fallback?: T) {
		this.connected = connected
		let changed = this.subscribe(promise)
		let request = this.request
		
		if (!request) {
			return
		}

		if (changed && connected) {
			this.track()
		}

		if (fallback === undefined || request.fallback === fallback) {
			return
		}

		let first = request.fallback === undefined
		request.fallback = fallback

		if (request.ready) {
			this.showFallback()
		}
		else if (first) {
			if (fallbacks.length === 0) {
				UpdateQueue.waitSeveralTicks().then(AwaitBlock.flushFallbacks)
			}

			fallbacks.push(request)
		}
	}

	/** Subscribes only when the input changes, even after resolution. */
	private subscribe(promise: Promise<T>) {
		if (this.source === promise) {
			return false
		}

		this.dispose()
		this.source = promise

		let request: AwaitRequest<T> = this.request = {target: this, ready: false, fallback: undefined}
		
		Promise.resolve(promise).then(
			value => request.target?.settle({value}),
			error => request.target?.settle({error})
		)
		return true
	}

	/** Skips requests that settled or were replaced before the fallback deadline. */
	private static flushFallbacks() {
		let batch = fallbacks
		fallbacks = []

		for (let request of batch) {
			if (!request.target) {
				continue
			}

			request.ready = true

			try {
				request.target.showFallback()
			}
			catch (error) {
				console.error(error)
			}
		}
	}

	/** Displays pending content once the host can accept it. */
	private showFallback() {
		let request = this.request!

		if (this.connected && request.fallback !== undefined) {
			let fallback = request.fallback
			request.fallback = undefined
			this.resolved(fallback)
		}
	}

	/** Restores a deferred result or resumes waiting in the current render scope. */
	connect() {
		this.connected = true

		if (this.result) {
			this.willUpdate()
		}
		else if (this.request) {
			this.track()

			if (this.request.fallback !== undefined && this.request.ready) {
				this.showFallback()
			}
		}
	}

	/** Tracks a request only while an asynchronous render is active. */
	private track() {
		if (!this.release && UpdateQueue.trackingAsyncUpdates) {
			let waiting = Promise.withResolvers<void>()
			this.release = waiting.resolve
			UpdateQueue.trackAsyncUpdate(waiting.promise)
		}
	}

	/** Stops blocking the render while retaining the eventual result. */
	disconnect() {
		this.connected = false
		this.releaseScope()
	}

	/** Releases an outstanding wait without allocating work for ordinary renders. */
	private releaseScope() {
		if (this.release) {
			this.release()
			this.release = undefined
		}
	}

	/** Schedules presentation before releasing the render scope. */
	private settle(result: {value: T} | {error: unknown}) {
		this.request!.target = undefined
		this.request = undefined
		this.result = result
		this.willUpdate()
		this.releaseScope()
	}

	/** Keeps a detached result for the next connection. */
	willUpdate() {
		if (this.connected) {
			UpdateQueue.enqueue(this)
		}
	}

	/** Applies the current result once, after earlier parent updates. */
	update() {
		let result = this.result
		if (!this.connected || !result) {
			return
		}

		this.result = undefined

		if ('error' in result) {
			this.rejected(result.error)
		}
		else {
			this.resolved(result.value)
		}
	}

	/** Suppresses obsolete results and releases the callback owner. */
	dispose() {
		this.releaseScope()

		if (this.request) {
			this.request.target = undefined
			this.request.fallback = undefined
			this.request = undefined
		}

		this.result = undefined
		this.source = null
	}
}
