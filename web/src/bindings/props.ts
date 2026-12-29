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

	protected constructor(target: T, observed: boolean, excluded: readonly string[] = []) {
		this.target = target
		this.observed = observed
		this.excluded = excluded
	}

	/** Updates only the supplied properties, including changes made to the same object. */
	update(props: Props<T> | null | undefined) {
		if (!props) {
			return
		}

		for (let key of Object.keys(props)) {
			if (!this.excluded.includes(key)) {
				PropsBindingBase.$set(this.target, key, Reflect.get(props, key), this.observed)
			}
		}
	}

	/**
	 * Writes a property from `:props` or a compiled assignment.
	 * Throws for invalid target properties.
	 * @internal
	 */
	static $set(target: object, key: string, value: unknown, observed: boolean) {
		let current = Reflect.get(target, key)
		if (key.startsWith('$') || key.startsWith('_') || key === 'constructor'
			|| typeof current === 'function' || !(key in target)) {
			throw new TypeError(`Invalid property '${key}'.`)
		}

		// Mutable objects must still pass through snapshotting setters such as layout.
		if ((value === null || typeof value !== 'object') && Object.is(current, value)) {
			return
		}

		if (!Reflect.set(target, key, value)) {
			throw new TypeError(`Cannot assign property '${key}'.`)
		}

		if (observed) {
			trackSetOne(target, key)
		}
	}
}
