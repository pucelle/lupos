import type {Observed} from 'lupos'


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
