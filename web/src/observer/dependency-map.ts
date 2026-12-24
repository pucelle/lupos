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
export type Subscribers = Updatable | Updatable[] | Set<Updatable>


/** Minimum subscribers before upgrade to Set storage. */
const MAX_ARRAY_SUBSCRIBERS = 8

/** Maximum subscribers to degrade to sequence from Set storage. */
const DEMOTE_TO_ARRAY_AT = 4


/** Check is current dependency storage type is a single Updatable. */
export function isSingleSubscriber(value: Subscribers): value is Updatable {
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

	/** Resolve the receiver once, including for multi-key notifications. */
	getSubscriptions(dep: object) {
		return this.updatableMap.get(dep)
	}

	/** A wildcard snapshot can outlive the subscriber that captured it. */
	ensureSubscriptions(dep: object) {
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
