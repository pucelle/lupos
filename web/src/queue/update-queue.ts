import {MiniHeap} from '../structs'
import {Updatable} from '../types'
import {AnimationFrame, IN_DEV, promisify} from '../utils'
import {untilBarriersComplete} from './barrier-queue'


/** Drain updates already in creation order directly and merge out-of-order arrivals by iid. */
class UpdateHeap {

	/** All pending updates, including those added during a flush. */
	private set = new Set<Updatable>()

	/** 
	 * Ordered run of updates awaiting execution.
	 * At most time, the enqueued items already in order,
	 * so a batch help to cache the start ordered part of the heap.
	 * Once batch check fail, will cache at the heap.
	 */
	private batch: Updatable[] = []

	/** Index of the next pending update in the run. */
	private index = 0

	/** Earlier arrivals that must preempt part of the ordered run. */
	private heap = new MiniHeap<Updatable>((a, b) => a.iid - b.iid)

	/** Whether both sources are empty. */
	isEmpty() {
		return this.set.size === 0
	}

	/** Whether this update is already pending. */
	has(upd: Updatable): boolean {
		return this.set.has(upd)
	}

	/** Append ordered work without heap maintenance. */
	add(upd: Updatable) {
		let batch = this.batch
		if (!batch.length || !this.index && batch[batch.length - 1].iid <= upd.iid) {
			batch.push(upd)
		}
		else {
			this.heap.add(upd)
		}

		this.set.add(upd)
	}

	/** Compare again after async waits in case earlier work arrived. */
	getHead(): Updatable {
		let next = this.batch[this.index]
		let earlier = this.heap.getHead()

		return earlier && (!next || earlier.iid < next.iid) ? earlier : next
	}

	/** 
	 * Reuse a selected head only when no wait or enqueue intervened.
	 * If already know the 
	 */
	popHead(upd = this.getHead()) {
		if (upd === this.batch[this.index]) {
			if (++this.index === this.batch.length) {
				this.batch.length = this.index = 0
			}
		}
		else {
			this.heap.popHead()
		}

		this.set.delete(upd)
		return upd
	}

	/** Drop all queued work. */
	clear() {
		this.batch.length = this.index = 0
		this.set.clear()
		this.heap.clear()
	}
}


/** Indicates queue update phase. */
const enum QueueUpdatePhase {

	/** Nothing to update. */
	NotStarted,

	/** Will update in next animation frame. */
	WillUpdate,

	/** Are updating, back to `NotStarted` after ended. */
	Updating,

	/** Are waiting for async updates complete. */
	WaitingAsync,

	/** Are calling complete callbacks. */
	CallingCompleteCallbacks,
}


/** Maximum updates per target before the queue completes. */
const MAX_UPDATES_PER_CYCLE = 100


class UpdateQueueClass {

	/** Development-only execution counts, shared by manual and queued updates. */
	private updatePasses?: Map<Updatable, number>

	/** @internal Detect reactive feedback before a component renders again. */
	$checkUpdateLoop(upd: Updatable) {
		let counts = this.updatePasses ??= new Map<Updatable, number>()

		// A manual update enqueued to avoid the queue end immediately and still active to accept.
		if ((this.phase === QueueUpdatePhase.NotStarted || this.phase === QueueUpdatePhase.CallingCompleteCallbacks)
			&& !this.completeCallbacks.length && this.heap.isEmpty()
		) {
			this.whenComplete(() => {})
		}

		let passes = (counts.get(upd) ?? 0) + 1
		if (passes > MAX_UPDATES_PER_CYCLE) {
			throw new Error('Reactive updates did not settle. Check render dependencies.')
		}

		counts.set(upd, passes)
	}

	/** Caches all callbacks in order. */
	readonly heap: UpdateHeap = new UpdateHeap()

	/** What's updating right now. */
	private phase: QueueUpdatePhase = QueueUpdatePhase.NotStarted

	/** Callbacks wait to be called after all the things update. */
	private completeCallbacks: (() => void)[] = []

	/** 
	 * The promises that will wait for before update next component.
	 * So if a `asyncComputed` will generate data after several micro task ticks,
	 * we will wait it, but for at most several micro task ticks.
	 */
	private decoPromises: Promise<void>[] = []

	/** The promises that will wait for before fully update completed. */
	private comPromises: Promise<void>[] = []

	/** Promises that can still change the DOM during a server render. */
	private pendingAsyncUpdates: Set<Promise<unknown>> | null = null

	/** 
	 * Enqueue a callback with a scope, will call it before the next animate frame.
	 * 
	 * `update` method can be an async function, but note never place `untilUpdateComplete` into it,
	 * or the whole callback and whole queue will be stuck and never run.
	 */
	enqueue(upd: Updatable) {

		// Must update it immediately, or it will be stuck because can't resolve promises.
		if (!this.heap.has(upd)) {
			this.heap.add(upd)
			this.willUpdate()
		}
	}

	/** Wait for a queued update or one enqueued by observers in the current turn. */
	whenUpdated(target: Updatable, subscribe: (callback: () => void) => void, callback: () => void) {
		if (this.hasEnqueued(target)) {
			subscribe(callback)
		}
		else {
			queueMicrotask(() => {
				if (this.hasEnqueued(target)) {
					subscribe(callback)
				}
				else {
					callback()
				}
			})
		}
	}

	/** Whether another queued update must run before observing settled output. */
	get hasPendingUpdates() {
		return !this.heap.isEmpty()
	}

	/** Whether target updatable has been enqueued or is updating. */
	hasEnqueued(upd: Updatable): boolean {
		return this.heap.has(upd)
	}

	/** 
	 * Calls callback all the enqueued callbacks called.
	 * Can safely read computed style and rendered properties after promise resolved.
	 */
	whenComplete(callback: () => void) {
		this.completeCallbacks.push(callback)
		this.willUpdate()
	}

	/** 
	 * Returns a promise which will be resolved after all the enqueued callbacks called.
	 * Can safely read computed style and rendered properties after promise resolved.
	 * 
	 * Note 'never' await it in an async update, or whole update process will be stuck.
	 */
	untilComplete(): Promise<void> {
		return promisify(this.whenComplete, this)
	}

	/** Run a render and wait for its queued updates, including async work they start. */
	async runUntilSettled<T>(start: () => Promise<T>, waitForData?: () => Promise<unknown>): Promise<T> {
		let previous = this.pendingAsyncUpdates
		let pending = new Set<Promise<unknown>>()
		this.pendingAsyncUpdates = pending

		try {
			let result = await start()
			await this.untilComplete()

			while (true) {
				await waitForData?.()
				await this.untilComplete()

				if (pending.size === 0) {
					return result
				}

				await Promise.all(pending)
			}
		}
		finally {
			this.pendingAsyncUpdates = previous
		}
	}

	/** Include a promise in the active render without blocking the update queue. */
	trackAsyncUpdate(promise: Promise<unknown>) {
		let pending = this.pendingAsyncUpdates
		if (!pending || pending.has(promise)) {
			return
		}

		pending.add(promise)
		let remove = () => pending.delete(promise)
		promise.then(remove, remove)
	}

	/** Enqueue a update task if not have. */
	willUpdate() {
		if (this.phase === QueueUpdatePhase.NotStarted) {
			AnimationFrame.requestCurrent(this.update.bind(this))
			this.phase = QueueUpdatePhase.WillUpdate
		}
		else if (this.phase === QueueUpdatePhase.WaitingAsync) {
			this.comPromises.push(Promise.resolve().then(() => this.updateSub()))
		}
	}

	/** Do updating. */
	private async update() {
		while (!this.heap.isEmpty() || this.completeCallbacks.length > 0) {
			this.phase = QueueUpdatePhase.Updating

			while (!this.heap.isEmpty()) {
				let upd = this.heap.getHead()!
				let beCom = Number.isInteger(upd.iid)

				// Will wait for several micro task ticks.
				if (beCom && this.decoPromises.length > 0) {
					await this.waitSeveralTicks()
				}
				else {
					this.heap.popHead(upd)
					this.updateEach(upd)
				}
			}


			// Here starts all the async updates once,
			// means if parent component want to remove child in an async update,
			// child component may be in updating.
			this.phase = QueueUpdatePhase.WaitingAsync

			// Promise list may be pushed by sub updates.
			while (this.comPromises.length > 0) {
				let promises = this.comPromises
				this.comPromises = []

				try {
					await Promise.all(promises)
				}
				catch (err) {
					console.warn(err)
				}
			}

			
			this.phase = QueueUpdatePhase.CallingCompleteCallbacks
			
			if (IN_DEV) {
				this.updatePasses?.clear()
			}

			let callbacks = this.completeCallbacks
			this.completeCallbacks = []

			// Calls callbacks, all components and watchers become stable now.
			for (let callback of callbacks) {
				try {
					callback()
				}
				catch (err) {
					console.error(err)
				}
			}

			// Also wait for all barriers complete.
			await untilBarriersComplete()

			// Wait for those very deep micro tasks to be completed.
			// Bad part is it may postpone callbacks to next frame.
			// await sleep(0)
		}

		// Back to start stage.
		this.phase = QueueUpdatePhase.NotStarted
	}

	/** Wait for serval ticks to see if deco promises resolved. */
	waitSeveralTicks() {
		let promises = this.decoPromises
		this.decoPromises = []

		// Wait for at most 3 micro task ticks.
		return Promise.race([
			Promise.all(promises),
			(async () => {
				for (let i = 0; i < 3; i++) {
					await Promise.resolve()
				}
			})(),
		])
	}

	/** Do updating to clear heap only. */
	private async updateSub() {
		while (!this.heap.isEmpty()) {
			let upd = this.heap.popHead()!
			this.updateEach(upd)
		}
	}

	/** Update each with error catching. */
	private updateEach(upd: Updatable) {
		try {
			if (Number.isInteger(upd.iid)) {
				let returned = upd.update()
				if (returned) {
					this.comPromises.push(returned)
				}
			}
			else {
				let returned = upd.update()
				if (returned) {
					this.decoPromises.push(returned)
					this.trackAsyncUpdate(returned)
				}
			}
		}
		catch (err) {
			console.error(err)
		}
	}
}


/** To manage the queue of update. */
export const UpdateQueue = /*#__PURE__*/new UpdateQueueClass()
