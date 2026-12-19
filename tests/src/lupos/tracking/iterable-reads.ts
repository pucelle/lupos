import type {Observed, UnObserved} from 'lupos'


/** Explicit property markers take priority over the containing object. */
class State implements Observed {

	/** Reactive members shared by the views. */
	readonly selected: Observed<Set<number>> = new Set()

	/** Internal bookkeeping. */
	readonly pending: UnObserved<Map<number, boolean>> = new Map()
}


/** Exercise getters, calls and nested destructuring in the emitted program. */
export class IterableReads implements Observed {

	/** Stable target for checking receiver identity. */
	readonly data = new State()

	/** Count evaluations outside the reactive dependency graph. */
	readonly calls: UnObserved<number[]> = []

	/** Receiver that must be evaluated only once. */
	get state() {
		this.calls.push(1)
		return this.data
	}

	/** Include a loop that never enters its body. */
	count() {
		let count = 0
		for (let _item of this.state.selected) {
			count++
		}
		return count
	}

	/** Suspend after the collection has already been tracked. */
	*values() {
		for (let value of this.state.selected) {
			yield value
		}
	}

	/** Track a call result before the first suspension. */
	async first(read: () => Observed<Set<number>>) {
		for await (let value of read()) {
			return value
		}
		return undefined
	}

	/** Only evaluate the chosen iterator source. */
	*conditional(useGetter: boolean) {
		for (let item of useGetter ? this.state.selected : this.data.selected) {
			yield item
		}
	}

	/** Check other wildcard reads. */
	copy() {
		return [...this.state.selected]
	}

	/** Only the selected set should notify. */
	change() {
		let {pending, selected} = this.state
		pending.set(1, true)
		selected.add(1)
	}

	/** Preserve nested property names through aliases. */
	clear() {
		let {state: {['pending']: queue, selected: items}} = this
		queue.clear()
		items.clear()
	}

	/** Explicit observed members also override an unobserved container. */
	read(source: UnObserved<State>) {
		let {pending, selected} = source
		return pending.size + selected.size
	}
}
