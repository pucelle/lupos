import {UpdateQueue} from '../queue'


/** Detach callbacks from abandoned promises even when a source never settles. */
interface AwaitRequest<T> {

	/** Cleared on settlement or replacement. */
	target?: AwaitBlock<T>
}


/** Share promise identity, cancellation and optional settlement tracking across template hosts. */
export class AwaitBlock<T> {

	/** Identity of the current input, including an already fulfilled value. */
	private source: Promise<T> | null = null

	/** Pending subscription. The source retains only this detachable reference. */
	private request?: AwaitRequest<T>

	/** Resolve a pending render scope even if the original request outlives it. */
	private release?: () => void

	/** Host-specific presentation of a successful request. */
	private resolved: (value: T) => void

	/** Host-specific failure channel. */
	private rejected: (error: unknown) => void

	constructor(resolved: (value: T) => void, rejected: (error: unknown) => void) {
		this.resolved = resolved
		this.rejected = rejected
	}

	/** Retain inputs when an owner is rendered again with the same promise. */
	update(promise: Promise<T>) {
		if (this.source === promise) {
			return false
		}

		this.dispose()
		this.source = promise
		let request: AwaitRequest<T> = this.request = {target: this}
		Promise.resolve(promise).then(
			value => request.target?.settle({value}),
			error => request.target?.settle({error})
		)
		return true
	}

	/** Test a delayed fallback against the exact request, including A to B to A replacement. */
	get pending(): object | undefined {
		return this.request
	}

	/** Join only the current async render scope, independently of the source's lifetime. */
	connect() {
		if (this.request && !this.release) {
			let waiting = Promise.withResolvers<void>()
			this.release = waiting.resolve
			UpdateQueue.trackAsyncUpdate(waiting.promise)
		}
	}

	/** A detached branch can retain the eventual result without blocking a render. */
	disconnect() {
		this.release?.()
		this.release = undefined
	}

	/** Enqueue the host update before releasing its async scope. */
	private settle(result: {value: T} | {error: unknown}) {
		this.request!.target = undefined
		this.request = undefined
		let release = this.release
		this.release = undefined

		try {
			if ('error' in result) {
				this.rejected(result.error)
			}
			else {
				this.resolved(result.value)
			}
		}
		finally {
			release?.()
		}
	}

	/** Suppress obsolete results and release the callback owner. */
	dispose() {
		this.disconnect()
		if (this.request) {
			this.request.target = undefined
			this.request = undefined
		}
		this.source = null
	}
}
