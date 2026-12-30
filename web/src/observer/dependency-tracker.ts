import {InternalPairKeysCounter, InternalSetMap} from '../structs/map'
import {DependencyMap, groupReads, includesRead, type DependencySequence} from './dependency-map'
import {Updatable} from '../types'
import {UpdateQueue} from '../queue'
import {IN_DEV} from '../utils'


/**
 * Small renders store alternating receivers and keys until a grouped or ninth distinct read,
 * then write to dependencies map in a bundle.
 */
const MAX_INLINE_READS = 8


/** Caches `Dependency <=> Updatable`. */
const DepMap: DependencyMap = /*#__PURE__*/new DependencyMap()

/** Tracker stack list. */
const trackerStack: (DependencyTracker | null)[] = []

/** Current updatable and dependencies that is doing capturing. */
let currentTracker: DependencyTracker | null = null


/** 
 * Check committed subscribers, including whole-object observers.
 * Can help to prevent multiple tracking set when there is no need to.
 */
export function hasSubscribers(obj: object, property?: PropertyKey): boolean {
	let subscriptions = DepMap.getSubscriptions(obj)
	if (!subscriptions) {
		return false
	}

	return property === undefined || property === ''
		? subscriptions.size > 0
		: subscriptions.has(property) || subscriptions.has('')
}


/** Replace dependencies only when rendering completes successfully. */
export function runTracked<T>(target: Updatable, render: () => T): T {
	beginTrack(target)
	let success = false

	try {
		let result = render()
		success = true
		return result
	}
	finally {
		endTrack(!success)
	}
}


/** When don't want to track anything inside. */
export function runUntracked<T>(read: () => T): T {
	let previous = currentTracker
	currentTracker = null

	try {
		return read()
	}
	finally {
		currentTracker = previous
	}
}


/** 
 * Begin to capture dependencies.
 * `updatable.willUpdate` will be called when any dependency get changed.
 * Would suggest executing the following codes in a `try{...}` statement.
 * 
 * You must ensure to end each begun capturing, or fatal error will happen.
 * You may use returned tracker object to do snapshot comparing.
 */
export function beginTrack(updatable: Updatable): DependencyTracker {
	trackerStack.push(currentTracker)
	return currentTracker = new DependencyTracker(updatable)
}


/** 
 * End capturing dependencies.
 * You must ensure to end each begun capturing, or fatal error will happen.
 */
export function endTrack(meetsError: boolean = false) {
	if (!meetsError) {
		currentTracker!.apply()
	}

	if (IN_DEV) {
		currentTracker!.$checkDependencyCount()
	}

	currentTracker = trackerStack.pop()!
}


/** 
 * When doing property getting, add a dependency.
 * Normally you have no need to call this, compiler will insert statements calls `trackGet` automatically.
 * Note if one property is not empty string, you must ensure it's the key of `obj`.
 */
export function trackGet(obj: object | null | undefined, ...properties: PropertyKey[]) {

	// A nullable property bag has no members to track until it is assigned.
	if (obj == null) {
		return
	}

	if (!currentTracker) {
		return
	}

	currentTracker.dependencies.addSeveral(obj, properties)
}


/** Record one dependency without allocating a property list. */
export function trackGetOne(obj: object | null | undefined, property: PropertyKey) {
	if (obj == null) {
		return
	}

	if (currentTracker) {
		currentTracker.$read(obj, property)
	}
}


/** 
 * When need to track all properties and descendant properties recursively
 * of an object as dependencies, e.g., when uses `JSON.stringify(...)`.
 * Note that compiler will not generate statements to call this, you must call it manually.
 */
export function trackGetDeeply(obj: object, maxDepth = 10) {
	if (!currentTracker) {
		return
	}

	if (maxDepth === 0) {
		return
	}

	// Array.
	if (Array.isArray(obj)) {
		trackGet(obj, '')

		for (let item of obj) {
			if (item && typeof item === 'object') {
				trackGetDeeply(item, maxDepth - 1)
			}
		}
	}

	// Plain object.
	else {
		trackGet(obj, '')
		
		for (let key of Object.keys(obj)) {
			let item = (obj as any)[key]
			if (item && typeof item === 'object') {
				trackGetDeeply(item, maxDepth - 1)
			}
		}
	}
}


/** 
 * When doing setting property, notify the dependency is changed.
 * Normally you have no need to call this, compiler will insert statements calls `trackSet` automatically.
 * Note if one property is not empty string, you must ensure it's the existing key of `obj`.
 */
export function trackSet(obj: object, ...properties: PropertyKey[]) {
	if (IN_DEV) {
		debug_repeated_writes(obj, properties)
	}

	DepMap.notify(obj, properties)
}


/** Notify one key, including observers of the entire receiver. */
export function trackSetOne(obj: object, property: PropertyKey) {
	if (IN_DEV) {
		debug_repeated_writes(obj, [property])
	}

	DepMap.notifyOne(obj, property)
}


/** Remove all dependencies of a updatable. */
export function untrack(updatable: Updatable) {
	DepMap.deleteUpdatable(updatable)
}



/** 
 * Contains captured dependencies, and the updatable,
 * which it need to call after any dependency get changed.
 * 
 * Can also use it to generate a dependency values snapshot,
 * you may compare it later to test whether any dependency has changed.
 */
export class DependencyTracker {

	/** updatable, to call it's `willUpdate` after any dependency changed. */
	readonly updatable: Updatable

	/** Never share mutable captures between trackers, including nested renders of the same target. */
	private reads?: DependencySequence

	/** Previously committed scalar reads, borrowed until the first difference. */
	private previous?: DependencySequence

	/** Length of the matching prefix, in array slots. */
	private matched = 0

	/** Materialize on grouped reads, large captures or explicit snapshot access. */
	private collected?: InternalSetMap<object, PropertyKey>

	/** Each object and accessed property in original insertion order. */
	get dependencies(): InternalSetMap<object, PropertyKey> {
		if (!this.collected) {
			let reads = this.reads ?? this.previous

			this.collected = reads
				? groupReads(reads, this.reads ? reads.length : this.matched)
				: new InternalSetMap()

			this.reads = this.previous = undefined
		}

		return this.collected
	}

	/** Whether in tracking. */
	tracking: boolean = false

	constructor(updatable: Updatable) {
		this.updatable = updatable
	}

	/** @internal Deduplicate short runs of scalar reads without allocating a Set per receiver. */
	$read(obj: object, key: PropertyKey) {
		if (this.collected) {
			this.collected.add(obj, key)
			return
		}

		let reads = this.reads
		if (!reads) {
			let previous = this.previous ??= DepMap.getSequence(this.updatable)
			if (previous) {
				let i = this.matched

				if (previous[i] === obj && previous[i + 1] === key) {
					this.matched += 2
					return
				}

				if (includesRead(previous, i, obj, key)) {
					return
				}

				reads = i ? previous.slice(0, i) : []
				this.previous = undefined
			}
			else {
				reads = []
			}

			this.reads = reads
		}
		else if (includesRead(reads, reads.length, obj, key)) {
			return
		}

		if (reads.length < MAX_INLINE_READS * 2) {
			reads.push(obj, key)
		}
		else {
			this.dependencies.add(obj, key)
		}
	}

	/** Commit only after a successful render. Shorter runs must drop the stale suffix. */
	apply() {
		let previous = this.previous

		if (this.collected) {
			DepMap.apply(this.updatable, this.collected)
		}
		else if (this.reads || previous) {
			if (this.reads) {
				this.previous = this.reads
				this.matched = this.reads.length
				this.reads = undefined
			}
			else if (previous && previous.length !== this.matched) {
				this.previous = previous.slice(0, this.matched)
			}
			
			DepMap.applySequence(this.updatable, this.previous!)
		}
		else {
			DepMap.deleteUpdatable(this.updatable)
		}

		this.tracking = true
	}

	/** @internal Short captures cannot exceed the diagnostic limit. Keep their maps lazy. */
	$checkDependencyCount() {
		let count = this.collected?.keyCount() ?? 0
		if (count > 500) {
			console.warn(`Too many dependencies (${count}) captured, try reduce some.`, this.collected)
		}
	}

	/** Remove current tracking from global tracking.  */
	remove() {
		DepMap.deleteUpdatable(this.updatable)
		this.tracking = false
	}

	/** 
	 * Compute current dependency values as a snapshot for comparing them later.
	 * Remember don't use this too frequently,
	 * it will get values by dynamic properties and affect performance.
	 */
	makeSnapshot(): any[] {
		return runUntracked(() => this.readSnapshot())
	}

	/** Reading an accessor for comparison must not subscribe an enclosing computed. */
	private readSnapshot(): any[] {
		let values: any[] = []

		for (let [dep, prop] of this.dependencies.flatEntries()) {
			if (prop === '') {
				values.push(DepMap.ensureSubscriptions(dep).version ??= 0)
			}
			else {
				values.push((dep as any)[prop])
			}
		}

		return values
	}

	/** Compare whether dependency values have changed from a previously computed snapshot. */
	compareSnapshot(oldValues: any[]): boolean {
		return runUntracked(() => this.snapshotChanged(oldValues))
	}

	/** Compare the same dependencies without re-running the original computation. */
	private snapshotChanged(oldValues: any[]): boolean {
		let index = 0

		// Important notes:
		// We assume each value in old values are always
		// have the same position with new values.
		// This is because haven't doing new tracking.

		for (let [dep, prop] of this.dependencies.flatEntries()) {
			let oldValue = oldValues[index]
			if (prop === '') {
				let newVersion = DepMap.getSubscriptions(dep)?.version
				if (newVersion !== oldValue) {
					return true
				}
			}
			else {
				let newValue = (dep as any)[prop]
				if (newValue !== oldValue) {
					return true
				}
			}

			index++
		}

		return false
	}
}



/** Get clear after queue update loop completed. */
let update_loop_tracking_counter: InternalPairKeysCounter<object, PropertyKey> = /*#__PURE__*/new InternalPairKeysCounter()


/** 
 * Call it to debug after each time update completed.
 * This `debug_xxx` functions should be eliminated in production mode.
 * 
 * To debug like:
 * `
 *   get property
 *   await ...
 *   set same property
 * `
 * 
 * and
 * `
 * for (...) {
 *   trackSet(...)
 * }
 * `
 */
function debug_repeated_writes(obj: object, properties: PropertyKey[]) {
	if (!obj) {
		console.warn(`'trackSet' source object must exist`, obj)
	}
	
	if (update_loop_tracking_counter.keyCount() === 0) {
		UpdateQueue.whenComplete(() => {
			update_loop_tracking_counter.clear()
		})
	}

	for (let prop of properties) {
		update_loop_tracking_counter.add(obj, prop)

		// Test shows, sliding may cause 10 times firing in one micro task tick.
		let count = update_loop_tracking_counter.get(obj, prop)
		if (count === 500) {
			console.warn(`Setting property '${prop as string}' at least ${count} times in one updating loop`, obj)
		}
	}
}
