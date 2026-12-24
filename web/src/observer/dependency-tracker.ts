import {InternalPairKeysCounter, InternalSetMap} from '../structs/map'
import {DependencyMap, groupReads, includesRead, isSingleSubscriber, type DependencySequence, type Subscribers, type Subscriptions} from './dependency-map'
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

	if (IN_DEV) {
		debug_on_track_get(obj)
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

	if (IN_DEV) {
		debug_on_track_get(obj)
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
	if (IN_DEV) {
		debug_on_track_get(obj)
	}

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
		debug_on_track_set(obj, properties)
	}

	let subscriptions = DepMap.getSubscriptions(obj)
	if (subscriptions) {
		if (properties.length === 1) {
			notifyOne(subscriptions, properties[0])
		}
		else {
			notifySeveral(subscriptions, properties)
		}
		
		advanceSnapshot(obj, subscriptions)
	}
}


/** Notify one key, including observers of the entire receiver. */
export function trackSetOne(obj: object, property: PropertyKey) {
	if (IN_DEV) {
		debug_on_track_set(obj, [property])
	}

	let subscriptions = DepMap.getSubscriptions(obj)
	if (subscriptions) {
		notifyOne(subscriptions, property)
		advanceSnapshot(obj, subscriptions)
	}
}


/** Notify a lone observer directly and snapshot a shared key before callbacks run. */
function notifyOne(subscriptions: Subscriptions, property: PropertyKey) {
	if (property === '') {
		notifySeveral(subscriptions)
		return
	}

	let direct = subscriptions.get(property)
	let wildcard = direct && subscriptions.size === 1 ? undefined : subscriptions.get('')

	if (direct && wildcard) {
		notifySeveral(subscriptions, [property])
		return
	}

	let match = direct ?? wildcard
	if (!match) {
		return
	}

	if (isSingleSubscriber(match)) {
		match.willUpdate()
	}
	else {
		let targets = Array.isArray(match) ? match.slice() : [...match]
		for (let target of targets) {
			target.willUpdate()
		}
	}
}


/** Collect before callbacks can change dependencies or start a nested write. */
function notifySeveral(subscriptions: Subscriptions, properties?: PropertyKey[]) {
	let first: Updatable | undefined
	let rest: Set<Updatable> | undefined

	/** Repeated keys often address the same single observer. */
	function add(target: Updatable) {
		if (!first) {
			first = target
		}
		else if (target !== first) {
			rest ??= new Set()
			rest.add(target)
		}
	}

	/** Snapshot and deduplicate before any callback can change subscriptions. */
	function collect(current: Subscribers | undefined) {
		if (!current) {
			return
		}

		if (isSingleSubscriber(current)) {
			add(current)
		}
		else {
			for (let target of current) {
				add(target)
			}
		}
	}

	// Keep earlier keys first when a grouped write expands to the whole object.
	let wholeObject = !properties
	if (properties) {
		for (let i = 0; i < properties.length; i++) {
			let key = properties[i]
			if (key === '') {
				wholeObject = true
				break
			}

			collect(subscriptions.get(key))
		}
	}

	if (wholeObject) {
		for (let current of subscriptions.values()) {
			collect(current)
		}
	}
	else {
		collect(subscriptions.get(''))
	}

	first?.willUpdate()
	
	if (rest) {
		for (let target of rest) {
			target.willUpdate()
		}
	}
}


/** Each write operation invalidates an existing element snapshot once. */
function advanceSnapshot(obj: object, subscriptions: Subscriptions) {
	if (subscriptions.version !== undefined) {
		subscriptions.version++
	}
	else if (!subscriptions.size) {

		// A callback may unsubscribe the last observer and take a new snapshot.
		let current = DepMap.getSubscriptions(obj)
		if (current?.version !== undefined) {
			current.version++
		}
	}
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
	private readSnapshot() {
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
	private snapshotChanged(oldValues: any[]) {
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
 * Call it to debug after each time set completed.
 * This `debug_xxx` functions should be eliminated in production mode.
 */
function debug_on_track_get(obj: object) {
	if (!obj) {
		console.warn(`'trackGet' source object must exist`, obj)
	}
}

/** 
 * Call it to debug after each time set completed.
 * This `debug_xxx` functions should be eliminated in production mode.
 */
function debug_on_track_set(obj: object, properties: PropertyKey[]) {
	if (!obj) {
		console.warn(`'trackSet' source object must exist`, obj)
	}

	// Get old and modify, and later set is very common.
	// Comment it because it brings many warnings.
	//debug_circular_tracking(obj, properties)

	debug_infinite_tracking(obj, properties)
}

/** 
 * This `debug_xxx` functions should be eliminated in production mode.
 * 
 * To debug like:
 * `
 *   get property
 *   ...
 *   set same property
 * `
 */
// function debug_circular_tracking(obj: object, properties: PropertyKey[]) {
// 	if (!currentTracker) {
// 		return
// 	}

// 	for (let prop of properties) {
// 		if (prop === '') {
// 			if (currentTracker.dependencies.hasKey(obj)) {
// 				console.warn(`Getting any property and setting property '' in one tracking loop`, obj)
// 			}
// 		}
// 		else {
// 			if (currentTracker.dependencies.has(obj, prop)) {
// 				console.warn(`Getting and setting property '${prop as string}' in one tracking loop`, obj)
// 			}
// 		}	
// 	}

// 	// Should also calls elements updatable, low frequency.
// 	if (!properties.includes('')) {
// 		if (currentTracker.dependencies.has(obj, '')) {
// 			console.warn(`Getting property '' and setting any property in one tracking loop`, obj)
// 		}
// 	}
// }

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
function debug_infinite_tracking(obj: object, properties: PropertyKey[]) {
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
