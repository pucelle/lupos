import {InternalSetMap} from '../structs/map'
import {Updatable} from '../types'


/** One of dependency storage type: sequence. */
export type DependencySequence = (object | PropertyKey)[]


/** Compare keys with the reads sequence, ignores matching `NaN`. */
export function includesRead(reads: DependencySequence, length: number, obj: object, key: PropertyKey): boolean {
	for (let i = 0; i < length; i += 2) {
		if (reads[i] === obj && reads[i + 1] === key) {
			return true
		}
	}

	return false
}


/** 
 * Convert a small reads sequence to a dependency map to store more items,
 * when the reads sequence itself have no enough space.
 */
export function groupReads(reads: DependencySequence, length: number): InternalSetMap<object, PropertyKey> {
	let result = new InternalSetMap<object, PropertyKey>()

	for (let i = 0; i < length; i += 2) {
		result.add(reads[i] as object, reads[i + 1] as PropertyKey)
	}

	return result
}


/** 
 * Keep small subscribers compact and avoid linear searches in large groups.
 * 
 * Dependency Storage, reduce about 10% CPU and 20% memory:
 * 0	No entry
 * 1	Updatable
 * 2–8	Updatable[]
 * 9+	Set<Updatable>
 */
type Subscribers = Updatable | Updatable[] | Set<Updatable>


/** Minimum subscribers before upgrade to Set storage. */
const MAX_ARRAY_SUBSCRIBERS = 8

/** Maximum subscribers to degrade to sequence from Set storage. */
const DEMOTE_TO_ARRAY_AT = 4


/** Check is current dependency storage type is a single Updatable. */
function isSingleSubscriber(value: Subscribers): value is Updatable {
	return 'willUpdate' in value
}


/** One receiver can have both property observers and a whole-object snapshot. */
export class Subscriptions extends Map<PropertyKey, Subscribers> {

	/** Created lazily when a wildcard dependency is sampled. */
	version?: number

	/** Add a subscription. may upgrade storage type. */
	add(key: PropertyKey, target: Updatable) {
		let current = this.get(key)
		if (!current) {
			this.set(key, target)
		}
		else if (isSingleSubscriber(current)) {
			if (current !== target) {
				this.set(key, [current, target])
			}
		}
		else if (Array.isArray(current)) {
			if (current.includes(target)) {
				return
			}

			if (current.length === MAX_ARRAY_SUBSCRIBERS) {
				this.set(key, new Set(current).add(target))
			}
			else {
				current.push(target)
			}
		}
		else {
			current.add(target)
		}
	}

	/** Delete a subscription. may downgrade storage type. */
	remove(key: PropertyKey, target: Updatable) {
		let current = this.get(key)

		if (!current || isSingleSubscriber(current)) {
			if (current === target) {
				this.delete(key)
			}
		}
		else if (Array.isArray(current)) {
			let index = current.indexOf(target)
			if (index === -1) {
				return
			}

			if (current.length === 2) {
				this.set(key, current[1 - index])
			}
			else {
				current.splice(index, 1)
			}
		}
		else if (current.delete(target) && current.size === DEMOTE_TO_ARRAY_AT) {
			this.set(key, [...current])
		}
	}

	/** Notify a lone observer directly and snapshot a shared key before callbacks run. */
	notifyOne(property: PropertyKey) {
		if (property === '') {
			this.notifySeveral()
			return
		}

		let match = this.get(property)
		if (!match) {
			match = this.get('')
			if (!match) {
				return
			}
		}
		else if (this.size > 1 && this.has('')) {
			this.notifySeveral([property])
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
	notifySeveral(properties?: readonly PropertyKey[]) {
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

		/** Collect each observer once before callbacks can change subscriptions. */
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

				collect(this.get(key))
			}
		}

		if (wholeObject) {
			for (let current of this.values()) {
				collect(current)
			}
		}
		else {
			collect(this.get(''))
		}

		first?.willUpdate()

		if (rest) {
			for (let target of rest) {
				target.willUpdate()
			}
		}
	}
}


/** 
 * Caches Dependencies <=> Updatable.
 * Can query all dependencies from a Updatable,
 * or query which Updatable from a dependency.
 */
export class DependencyMap {

	/** Caches `Updatable -> Dependency -> Dependency Key`. */
	private dependencyMap = new WeakMap<Updatable, DependencySequence | InternalSetMap<object, PropertyKey>>()

	/** Caches `Dependency -> Dependency Key -> Updatable`. */
	private updatableMap = new WeakMap<object, Subscriptions>()

	/** When doing getting property, add dependencies. */
	apply(updatable: Updatable, deps: InternalSetMap<object, PropertyKey>) {
		if (deps.keyCount() > 0) {
			this.updateUpdatableMap(updatable, deps)

			// Must after previous step.
			this.dependencyMap.set(updatable, deps)
		}
		else {
			this.deleteUpdatable(updatable)
		}
	}
	
	/** Reconcile reverse subscriptions with the new dependency set. */
	private updateUpdatableMap(u: Updatable, newDeps: InternalSetMap<object, PropertyKey>) {
		let previous = this.getDependencies(u)

		if (previous) {

			// Fully retained key count.
			// If it equals new dep key count, have no need to adding new.
			let retained = 0

			for (let [dep, oldProps] of previous.entries()) {
				let props = newDeps.get(dep)
				let kept = 0

				for (let key of oldProps) {
					if (props?.has(key)) {
						kept++
					}
					else {
						this.unsubscribe(dep, key, u)
					}
				}
				
				if (kept === props?.size) {
					retained++
				}
			}

			if (retained === newDeps.keyCount()) {
				return
			}
		}

		for (let [dep, props] of newDeps.entries()) {
			let subscriptions = this.ensureSubscriptions(dep)
			let old = previous?.get(dep)

			for (let key of props) {
				if (!old?.has(key)) {
					subscriptions.add(key, u)
				}
			}
		}
	}

	/** Small captures keep ordered pairs without also allocating one Set per receiver. */
	getSequence(target: Updatable): DependencySequence | undefined {
		let previous = this.dependencyMap.get(target)
		return Array.isArray(previous) ? previous : undefined
	}

	/** Compare with the current graph, including nested updates of the same target. */
	applySequence(target: Updatable, next: DependencySequence) {
		let previous = this.dependencyMap.get(target)
		if (previous === next) {
			return
		}

		if (previous && !Array.isArray(previous)) {
			this.updateUpdatableMap(target, groupReads(next, next.length))
		}
		else {
			if (previous) {
				this.removeReads(target, previous, next)
			}

			for (let i = 0; i < next.length; i += 2) {
				let obj = next[i] as object
				let key = next[i + 1] as PropertyKey

				if (!previous || !includesRead(previous, previous.length, obj, key)) {
					this.ensureSubscriptions(obj).add(key, target)
				}
			}
		}

		this.dependencyMap.set(target, next)
	}

	/** Drop old scalar keys directly, even when the target disconnects completely. */
	private removeReads(target: Updatable, previous: DependencySequence, next?: DependencySequence) {
		for (let i = 0; i < previous.length; i += 2) {
			let obj = previous[i] as object
			let key = previous[i + 1] as PropertyKey

			if (!next || !includesRead(next, next.length, obj, key)) {
				this.unsubscribe(obj, key, target)
			}
		}
	}

	/** Notify a grouped write once, even when several keys share observers. */
	notify(obj: object, properties: readonly PropertyKey[]) {
		if (properties.length === 1) {
			this.notifyOne(obj, properties[0])
		}
		else {
			let subscriptions = this.getSubscriptions(obj)
			if (subscriptions) {
				subscriptions.notifySeveral(properties)
				this.advanceSnapshot(obj, subscriptions)
			}
		}
	}

	/** Notify a single key without allocating a property list. */
	notifyOne(obj: object, property: PropertyKey) {
		let subscriptions = this.getSubscriptions(obj)
		if (subscriptions) {
			subscriptions.notifyOne(property)
			this.advanceSnapshot(obj, subscriptions)
		}
	}

	/** Invalidate an existing wildcard snapshot once per write. */
	private advanceSnapshot(obj: object, subscriptions: Subscriptions) {
		if (subscriptions.version !== undefined) {
			subscriptions.version++
		}
		else if (!subscriptions.size) {

			// A callback may unsubscribe the last observer and take a new snapshot.
			let current = this.getSubscriptions(obj)
			if (current?.version !== undefined) {
				current.version++
			}
		}
	}

	/** Resolve the receiver once, including for multi-key notifications. */
	getSubscriptions(dep: object): Subscriptions | undefined {
		return this.updatableMap.get(dep)
	}

	/** A wildcard snapshot can outlive the subscriber that captured it. */
	ensureSubscriptions(dep: object): Subscriptions {
		let subscriptions = this.updatableMap.get(dep)

		if (!subscriptions) {
			subscriptions = new Subscriptions()
			this.updatableMap.set(dep, subscriptions)
		}

		return subscriptions
	}

	/** Drop idle receivers unless their snapshot must still advance on writes. */
	private unsubscribe(dep: object, key: PropertyKey, target: Updatable) {
		let subscriptions = this.updatableMap.get(dep)!
		subscriptions.remove(key, target)

		if (!subscriptions.size && subscriptions.version === undefined) {
			this.updatableMap.delete(dep)
		}
	}

	/** Get all dependencies by associated Updatable. */
	getDependencies(updatable: Updatable): InternalSetMap<object, PropertyKey> | undefined {
		let deps = this.dependencyMap.get(updatable)
		return Array.isArray(deps) ? groupReads(deps, deps.length) : deps
	}

	/** Delete a Updatable and all of its associated dependency and keys. */
	deleteUpdatable(updatable: Updatable) {
		let deps = this.dependencyMap.get(updatable)

		if (Array.isArray(deps)) {
			this.removeReads(updatable, deps)
		}
		else if (deps) {
			for (let [dep, prop] of deps.flatEntries()) {
				this.unsubscribe(dep, prop, updatable)
			}
		}

		this.dependencyMap.delete(updatable)
	}
}
