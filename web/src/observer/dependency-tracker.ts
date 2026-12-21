import {InternalPairKeysCounter, InternalSetMap} from '../structs/map'
import {DependencyMap} from './dependency-map'
import {Updatable} from '../types'
import {UpdateQueue} from '../queue'
import {IN_DEV} from '../utils'


/** Caches `Dependency <=> Updatable`. */
const DepMap: DependencyMap = /*#__PURE__*/new DependencyMap()

/** Mark the latest version of objects which are tracking elements. */
const ElementsDepVersionMap: WeakMap<object, number> = /*#__PURE__*/new WeakMap()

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
		? subscriptions.keyCount() > 0
		: !!(subscriptions.get(property)?.size || subscriptions.get('')?.size)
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
	if (currentTracker || trackerStack.length) {
		trackerStack.push(currentTracker)
	}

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
		debug_on_track_end(currentTracker!)
	}

	if (trackerStack.length > 0) {
		currentTracker = trackerStack.pop()!
	}
	else {
		currentTracker = null
	}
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
		currentTracker.dependencies.add(obj, property)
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
	}

	advanceSnapshot(obj)
}


/** Notify one key, including observers of the entire receiver. */
export function trackSetOne(obj: object, property: PropertyKey) {
	if (IN_DEV) {
		debug_on_track_set(obj, [property])
	}

	let subscriptions = DepMap.getSubscriptions(obj)
	if (subscriptions) {
		notifyOne(subscriptions, property)
	}

	advanceSnapshot(obj)
}


/** The usual single-key path walks one subscription set without creating a collection. */
function notifyOne(subscriptions: InternalSetMap<PropertyKey, Updatable>, property: PropertyKey) {
	if (property === '') {
		notifySeveral(subscriptions)
		return
	}

	let direct = subscriptions.get(property)
	let wildcard = subscriptions.get('')

	if (direct && wildcard) {
		notifySeveral(subscriptions, [property])
		return
	}

	let targets = direct ?? wildcard
	if (!targets) {
		return
	}

	// A callback can remove and re-add itself while other observers keep the set alive.
	if (targets.size === 1) {
		for (let target of targets) {
			target.willUpdate()
			return
		}
	}
	else {
		for (let target of [...targets]) {
			target.willUpdate()
		}
	}
}


/** Collect before callbacks can change dependencies or start a nested write. */
function notifySeveral(subscriptions: InternalSetMap<PropertyKey, Updatable>, properties?: PropertyKey[]) {
	let first: Updatable | undefined
	let rest: Set<Updatable> | undefined

	// Visit wildcard subscriptions last unless an explicit whole-object write covers them.
	for (let i = 0; i <= (properties?.length ?? 0); i++) {
		let property = properties?.[i]
		let whole = !properties || property === ''
		let targets = whole ? subscriptions.values() : subscriptions.get(property ?? '')

		if (targets) {
			for (let target of targets) {
				if (!first) {
					first = target
				}
				else if (target !== first) {
					rest ??= new Set()
					rest.add(target)
				}
			}
		}

		if (whole) {
			break
		}
	}

	first?.willUpdate()
	
	if (rest) {
		for (let target of rest) {
			target.willUpdate()
		}
	}
}


/** Each write operation invalidates an existing element snapshot once. */
function advanceSnapshot(obj: object) {
	let version = ElementsDepVersionMap.get(obj)
	if (version !== undefined) {
		ElementsDepVersionMap.set(obj, version + 1)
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

	/** Each object and accessed property. */
	readonly dependencies: InternalSetMap<object, PropertyKey> = new InternalSetMap()

	/** Whether in tracking. */
	tracking: boolean = false

	constructor(updatable: Updatable) {
		this.updatable = updatable
	}

	/** Apply or restore current tracking to global tracking. */
	apply() {
		DepMap.apply(this.updatable, this.dependencies)
		this.tracking = true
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
				let version = ElementsDepVersionMap.get(dep)
				if (version === undefined) {
					ElementsDepVersionMap.set(dep, version = 0)
				}
				values.push(version)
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
				let newVersion = ElementsDepVersionMap.get(dep)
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

/** This `debug_xxx` functions should be eliminated in production mode. */
function debug_on_track_end(tracker: DependencyTracker) {
	debug_tracking_count(tracker)
}

/** This `debug_xxx` functions should be eliminated in production mode. */
function debug_tracking_count(tracker: DependencyTracker) {
	if (tracker.dependencies.keyCount() > 500) {
		console.warn(`Too many dependencies (${tracker.dependencies.keyCount()}) captured, try reduce some.`, tracker.dependencies)
	}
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
