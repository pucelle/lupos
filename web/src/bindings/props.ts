import {trackSetOne} from '../observer'


/** Compare the declared property with a writable copy, excluding readonly fields and getters. */
type WritableKey<T, K extends keyof T> =
	(<V>() => V extends Pick<T, K> ? 1 : 2) extends
	(<V>() => V extends {-readonly [P in K]: T[P]} ? 1 : 2) ? K : never


/** Public writable inputs of the concrete element, excluding methods and internal APIs. */
type PropKeys<T> = {
	[K in keyof T]-?: K extends string
		? K extends `$${string}` | `_${string}` ? never
		: NonNullable<T[K]> extends Function ? never
		: WritableKey<T, K>
		: never
}[keyof T]


/** Map the keys separately so writes to a plain bag do not resolve to native DOM declarations. */
export type Props<T> = {[K in PropKeys<T>]?: T[K]}


/** Apply a property bag without competing with explicit template inputs. */
export abstract class PropsBindingBase<T extends object> {

	/** Element or component receiving the property writes. */
	private readonly target: T

	/** Component fields need explicit write notifications. */
	private readonly observed: boolean

	/** Explicit inputs win independently of attribute order. */
	private readonly excluded: readonly string[]

	/** Capture each pre-binding value only while the bag owns that key. */
	private originals = new Map<string, unknown>()

	protected constructor(target: T, observed: boolean, excluded: readonly string[] = []) {
		this.target = target
		this.observed = observed
		this.excluded = excluded
	}

	/** Re-read own keys on every render, including in-place additions and deletions. */
	update(props: Props<T> | null | undefined) {
		for (let [key, original] of this.originals) {
			if (!props || !Object.prototype.propertyIsEnumerable.call(props, key)) {
				assignProp(this.target, key, original, this.observed)
				this.originals.delete(key)
			}
		}

		if (props) {
			for (let key of Object.keys(props)) {
				if (this.excluded.includes(key)) {
					continue
				}

				this.capture(key)
				assignProp(this.target, key, Reflect.get(props, key), this.observed)
			}
		}
	}

	/** @internal Fixed HTML inputs never release individual keys. */
	static $set(target: object, key: string, value: unknown, observed: boolean) {
		assignProp(target, key, value, observed, true)
	}

	/** @internal Fixed Paint inputs still restore their original values on disposal. */
	$set(key: string, value: unknown) {
		this.capture(key)
		assignProp(this.target, key, value, this.observed)
	}

	/** Snapshot a key only when it first becomes owned. */
	private capture(key: string) {
		if (!this.originals.has(key)) {
			this.originals.set(key, readProp(this.target, key))
		}
	}

	/** A disabled conditional bag relinquishes ownership immediately. */
	dispose() {
		this.update(null)
	}
}


/** Verify that the target exposes a writable input before taking ownership. */
function readProp(target: object, key: string) {
	let original = Reflect.get(target, key)
	if (key.startsWith('$') || key.startsWith('_') || key === 'constructor'
		|| typeof original === 'function' || !(key in target)) {
		throw new TypeError(`Invalid property '${key}'.`)
	}

	return original
}


/** Mutable objects must still pass through snapshotting setters such as layout. */
function assignProp(target: object, key: string, value: unknown, observed: boolean, validate = false) {
	let primitive = value === null || typeof value !== 'object'
	let current = validate ? readProp(target, key) : primitive ? Reflect.get(target, key) : undefined
	if (primitive && Object.is(current, value)) {
		return
	}

	if (!Reflect.set(target, key, value)) {
		throw new TypeError(`Cannot assign property '${key}'.`)
	}

	if (observed) {
		trackSetOne(target, key)
	}
}
