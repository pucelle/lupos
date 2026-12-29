import type {Observed, UnObserved} from 'lupos'


/** Represents a retained node that handles its own invalidation. */
class NodeBase implements UnObserved {

	/** The value read without an automatic subscription. */
	value = 1
}


/** Represents an item that inherits its observation policy. */
class Item extends NodeBase {}


/** Represents an observed item in an unobserved array. */
class Model implements Observed {

	/** The value that triggers updates to readers of the model. */
	value = 2
}


/** Represents collections whose membership and item fields have independent subscriptions. */
export class Collections implements Observed {

	/** The array that inherits observation from this owner. */
	items: Item[] = [new Item()]

	/** The equivalent generic array declaration. */
	generic: Array<Item> = [new Item()]

	/** The array that can be replaced with `null`. */
	optional: Item[] | null = [new Item()]

	/** The outer array containing the same observed list. */
	nested: Item[][] = [this.items]

	/** The explicitly observed array of unobserved items. */
	visible: Observed<Item[]> = [new Item()]

	/** The unobserved array of observed models. */
	hidden: UnObserved<Model[]> = [new Model()]

	/** The array whose item annotation is erased by TypeScript. */
	plain: UnObserved<{value: number}>[] = [{value: 3}]

	/** Returns values from indexed reads, destructuring, callbacks, loops and shallow copies. */
	read() {
		let [first] = this.items
		let values = [this.items[0].value, first.value]
		for (let item of this.items) {
			values.push(item.value)
		}

		return [
			values,
			this.items.slice().map(item => item.value),
			this.generic.map(item => item.value),
			this.optional?.map(item => item.value),
			this.nested[0].map(item => item.value),
			this.visible.map(item => item.value),
			this.hidden.map(item => item.value),
			this.plain.map(item => item.value),
		]
	}

	/** Appends items to both observed and unobserved arrays. */
	append() {
		this.items.push(new Item())
		this.generic.push(new Item())
		this.optional?.push(new Item())
		this.visible.push(new Item())
		this.hidden.push(new Model())
	}
}


/** Represents collections with distinct membership, key and value subscriptions. */
export class KeyedCollections implements Observed {

	/** The unobserved key shared by the map and set. */
	key = new Item()

	/** The independently observed value. */
	model = new Model()

	/** The map with inherited key and value policies. */
	map = new Map([[this.key, this.model]])

	/** The set whose items inherit an opt-out. */
	set = new Set([this.key])

	/** The map whose explicit markers override the enclosing owner. */
	inverse: Map<Observed<{value: number}>, UnObserved<{value: number}>> = new Map([[this.model, this.key]])

	/** The unobserved container holding an observed model. */
	hidden: UnObserved<Map<Item, Model>> = this.map

	/** The field annotations reverse the class defaults for both positions. */
	overrides: Map<UnObserved<Model>, Observed<Item>> = new Map([[this.model, this.key]])

	/** The optional map with an explicit value opt-out. */
	optional: Map<number, UnObserved<{value: number}>> | null = new Map([[0, this.key]])

	/** The constructor supplies the item's observation policy. */
	plain = new Set<UnObserved<{value: number}>>([this.key])

	/** Returns fields from both sides of each entry. */
	entries() {
		let total = 0
		for (let [key, value] of this.map) {
			total += key.value + value.value
		}
		return total
	}

	/** Returns the total using explicit entry positions and separate iterators. */
	positions() {
		let total = 0
		for (let [key, value] of this.inverse.entries()) {
			total += key.value + value.value
		}
		for (let pair of this.inverse) {
			total += pair[0].value + pair[1].value
		}
		for (let key of this.inverse.keys()) {
			total += key.value
		}
		for (let value of this.inverse.values()) {
			total += value.value
		}
		return total
	}

	/** Returns the total from iterators whose annotations override the inferred classes. */
	overriddenFields() {
		let total = 0
		for (let key of this.overrides.keys()) {
			total += key.value
		}
		for (let value of this.overrides.values()) {
			total += value.value
		}
		return total
	}

	/** Returns the value from a map that opts out of membership tracking. */
	lookup() {
		return this.hidden.get(this.key)?.value
	}

	/** Returns a field through a nullable receiver and an optional result. */
	optionalLookup() {
		return this.optional?.get(0)?.value
	}

	/** Returns the sum from a synchronous callback with a block body. */
	mapCallback() {
		let total = 0
		this.map.forEach((value, key) => {
			total += value.value + key.value
		})
		return total
	}

	/** Returns the sum using the two equivalent set callback arguments. */
	setCallback() {
		let total = 0
		this.set.forEach((value, key) => total += value.value + key.value)
		return total
	}

	/** Returns both copies of the same value from each set entry. */
	setEntries() {
		let total = 0
		for (let [key, value] of this.plain.entries()) {
			total += key.value + value.value
		}
		return total
	}

	/** Updates each field according to its own observation policy. */
	change() {
		this.inverse.forEach((value, key) => {
			value.value++
			key.value++
		})
		this.set.forEach(value => value.value++)
		this.inverse.get(this.model)!.value++
	}

	/** Adds entries to collections that may have been empty during a read. */
	insert() {
		this.map.set(this.key, this.model)
		this.set.add(this.key)
		this.plain.add(this.key)
	}
}


/** Execution-sensitive tracking cases exercised by the runtime compiler tests. */
export class Execution implements Observed {

	/** Short-circuit operands. */
	flag = false
	a = 1
	b = 2

	/** Repeated input, empty until supplied by the caller. */
	list: number[] = []

	/** A nested read would throw when no branch was taken. */
	item: {sub: {x: number}} | null = null

	/** Receiver for computed writes. */
	values: Record<string, number | undefined> = {}

	/** Count evaluation without changing the receiver field. */
	count = 0

	/** Returns whether the method overrides the base implementation without tracking the prototype. */
	get overridesAnd() {
		return this.and !== Execution.prototype.and
	}

	/** Returns the base class prototype through a literal property access. */
	get basePrototype() {
		return Execution['prototype']
	}

	/** Reads a mutable property named `prototype` on an ordinary object. */
	readPrototype(data: Observed<{prototype: number}>) {
		return data.prototype
	}

	/** A getter must run once per authored use. */
	get current() {
		this.count++
		return this.item
	}

	/** Test the skipped right side of a conjunction. */
	and() {
		return this.flag && this.a ? this.b : this.a
	}

	/** Test the skipped right side of a disjunction. */
	or() {
		return this.flag || this.a ? this.a : this.b
	}

	/** Test a negated nested condition. */
	negated() {
		return !(this.flag && this.a) ? this.a : this.b
	}

	/** Preserve optional chaining through a nested receiver. */
	optional() {
		return this.item?.sub.x
	}

	/** Preserve nullable getter evaluation. */
	getOptional() {
		return this.current?.sub.x
	}

	/** Earlier operands can change the getter result. */
	ordered(before: () => number) {
		return before() + this.current!.sub.x
	}

	/** A getter guarding a computed index must run before its argument. */
	getKey(key: () => 'sub') {
		return this.current?.[key()]?.x
	}

	/** A repeated getter must never be lifted outside its callback. */
	getRepeated() {
		return this.list.map(n => n + this.current!.sub.x)
	}

	/** An optional index should stay lazy. */
	optionalKey(key: () => 'sub') {
		return this.item?.[key()]?.x
	}

	/** Read the nested receiver once the callback actually runs. */
	map() {
		return this.list.map(n => n + this.item!.sub.x)
	}

	/** Zero iterations must not evaluate a nested receiver. */
	loop() {
		let sum = 0
		for (let n of this.list) {
			sum += n + this.item!.sub.x
		}
		return sum
	}

	/** The unmatched path evaluates neither body. */
	select(key: number) {
		switch (key) {
			case 1: return this.item!.sub.x
			case 2: return this.item!.sub.x + 1
		}
		return 0
	}

	/** A successful first case skips later labels. */
	label(key: number) {
		switch (key) {
			case 1: return 1
			case this.item!.sub.x: return 2
			default: return 0
		}
	}

	/** No write for unmatched keys. */
	switchWrite(key: number) {
		switch (key) {
			case 1: this.a++; break
			case 2: this.a++; break
		}
	}

	/** Skip iterations without a write. */
	add() {
		for (let n of this.list) {
			if (n > 0) {
				this.a += n
			}
		}
	}

	/** Never notify for callback slots skipped by forEach. */
	each() {
		this.list.forEach(n => this.a = n)
	}

	/** A break skips later writes and reaches the single trailing notification. */
	stop() {
		for (let n of this.list) {
			if (!n) {
				break
			}
			this.a = n
		}
	}

	/** Preserve the assigned result and notify the exact index after the write. */
	mapWrites() {
		return this.list.map((n, index) => this.values[index] = n)
	}

	/** Keep per-element receivers and dynamic keys local. */
	indexed(keys: string[]) {
		for (let key of keys) {
			this.values[key] = 1
		}
	}

	/** Notify only the executed path when the loop exits early. */
	exit() {
		for (let n of this.list) {
			if (n < 0) {
				continue
			}
			if (!n) {
				return
			}
			this.a = n
		}
	}

	/** Conditional writes in expression context must return the selected value. */
	assign(key: () => string, value: () => number) {
		return this.values[key()] ??= value()
	}

	/** Short-circuit assignments must not lose the result. */
	andAssign() {
		return this.a &&= 3
	}

	/** Assign only for falsy values. */
	orAssign() {
		return this.a ||= 3
	}

	/** An ordinary assignment is still a notification even for an equal value. */
	same() {
		this.a = this.a
	}

	/** Select a different nested receiver on each iteration. */
	private choose(item: {sub: {x: number}}) {
		this.item = item
	}

	/** Both forms must subscribe to each selected receiver. */
	changing(rows: {sub: {x: number}}[], mapped: boolean) {
		if (mapped) {
			return rows.map(row => {
				this.choose(row)
				return this.item!.sub.x
			})
		}

		let values: number[] = []
		for (let row of rows) {
			this.choose(row)
			values.push(this.item!.sub.x)
		}

		return values
	}

	/** Both labeled jumps skip the inner loop's trailing notification. */
	jump(again: boolean) {
		outer: for (let n of this.list) {
			for (let value of [n]) {
				this.a = value
				if (again) {
					continue outer
				}
				break outer
			}
		}
	}
}
