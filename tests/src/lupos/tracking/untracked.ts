import {Observed, UnObserved, untracked as skip} from 'lupos'


/** Interface annotations exclude only the named property. */
export interface Options extends Observed {

	/** @untracked */
	filter?: (item: number) => boolean
	active: boolean
}


/** Inherited markers still apply through generic receivers. */
class Base<T> implements Observed {

	/** Optional callback. */
	@skip
	predicate?: (item: T) => boolean
}


/** Exercise property and value observation separately. */
export class Fields extends Base<number> {

	@skip
	data: Observed<{value: number}> = {value: 0}

	@skip
	cache: UnObserved<Set<number>> = new Set()

	normal: UnObserved<Set<number>> = new Set()

	/** Read through aliases, destructuring and literal keys. */
	read(options: Options) {
		let alias = this
		let {predicate: callback} = alias
		let {filter, active} = options
		return [
			this.predicate?.(1), alias['predicate']?.(1), callback?.(1),
			filter?.(1), options.filter?.(1), active,
			this.data.value, this.cache.size, this.normal.size,
		]
	}

	/** Mutate fields and their values. */
	change(options: Options) {
		this.predicate = value => value > 0
		this['predicate'] = undefined
		delete this.predicate
		options.filter = undefined
		this.data.value++
		this.cache.add(1)
		this.normal.add(1)
	}

	/** Replace observed and unobserved values. */
	replace() {
		this.data = {value: 1}
		this.cache = new Set()
		this.normal = new Set()
	}
}
