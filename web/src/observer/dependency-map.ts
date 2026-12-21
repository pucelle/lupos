import {InternalSetMap} from '../structs/map'
import {InternalWeakPairKeysSetMap} from '../structs/map-weak'
import {Updatable} from '../types'


/** 
 * Caches Dependencies <=> Updatable.
 * Can query all dependencies from a Updatable,
 * or query which Updatable from a dependency.
 */
export class DependencyMap {

	/** Caches `Updatable -> Dependency -> Dependency Key`. */
	private dependencyMap: InternalWeakPairKeysSetMap<Updatable, object, PropertyKey> = new InternalWeakPairKeysSetMap()

	/** Caches `Dependency -> Dependency Key -> Updatable`. */
	private updatableMap: InternalWeakPairKeysSetMap<object, PropertyKey, Updatable> = new InternalWeakPairKeysSetMap()

	/** When doing getting property, add dependencies. */
	apply(updatable: Updatable, deps: InternalSetMap<object, PropertyKey>) {
		if (deps.keyCount() > 0) {
			this.updateUpdatableMap(updatable, deps)

			// Must after previous step.
			this.dependencyMap.setSecond(updatable, deps)
		}
		else {
			this.deleteUpdatable(updatable)
		}
	}
	
	/** Reconcile reverse subscriptions with the new dependency set. */
	private updateUpdatableMap(u: Updatable, newDeps: InternalSetMap<object, PropertyKey>) {
		let previous = this.dependencyMap.getSecond(u)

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
						this.updatableMap.delete(dep, key, u)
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
			this.updatableMap.addByGroupOfSecondKeys(dep, props, u, previous?.get(dep))
		}
	}

	/** Resolve the receiver once, including for multi-key notifications. */
	getSubscriptions(dep: object) {
		return this.updatableMap.getSecond(dep)
	}

	/** Get all dependencies by associated Updatable. */
	getDependencies(updatable: Updatable): InternalSetMap<object, PropertyKey> | undefined {
		return this.dependencyMap.getSecond(updatable)
	}

	/** Delete a Updatable and all of its associated dependency and keys. */
	deleteUpdatable(updatable: Updatable) {
		let deps = this.dependencyMap.getSecond(updatable)
		if (deps) {
			for (let [dep, prop] of deps.flatEntries()) {
				this.updatableMap.delete(dep, prop, updatable)
			}
		}

		this.dependencyMap.deleteSecondOf(updatable)
	}
}
