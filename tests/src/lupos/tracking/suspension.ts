import {type Observed, UpdateQueue} from 'lupos'


/** Observe the same property across multiple opportunities for the update queue to run. */
export class SuspendedWrites implements Observed {

	/** Last value exposed to the observer. */
	value = 0

	/** Indexed writes use a separate optimizer path. */
	items = [0, 0]

	/** Check a real update queue flush after every assignment. */
	async flush(values: number[]) {
		for (let value of values) {
			this.value = value
			await UpdateQueue.untilComplete()
		}
	}

	/** The implicit suspension also applies to the enclosing loop. */
	async nestedForAwait() {
		for (let i = 1; i <= 2; i++) {
			this.value = i
			for await (let item of [i]) {
				void item
			}
		}
	}

	/** The iterator source is awaited once before the synchronous loop. */
	async awaitSource() {
		for (let value of await Promise.resolve([1, 2])) {
			this.value = value
		}
	}

	/** A single-statement body still runs after each iterator advance. */
	async singleStatement() {
		for await (let value of [1, 2])
			this.value = value
	}

	/** Writes on either side of a suspension need separate notifications. */
	async repeated() {
		for (let i = 0; i < 2; i++) {
			this.value = i * 2 + 1
			await Promise.resolve()
			this.value = i * 2 + 2
		}
	}

	/** An outer write cannot cover successive iterations. */
	async forOf(values: number[]) {
		this.value = -1
		for (let value of values) {
			this.value = value
			await Promise.resolve()
		}
		this.value = 3
	}

	/** Each iterator advance can suspend even with a synchronous body. */
	async forAwait(values: number[]) {
		this.value = -1
		for await (let value of values) {
			this.value = value
		}
		this.value = 3
	}

	/** Counted loop with a conditional suspension. */
	async counted() {
		for (let i = 1; i <= 2; i++) {
			this.value = i
			if (i === 1) {
				await Promise.resolve()
			}
		}
	}

	/** Test the back edge of a precondition loop. */
	async whileLoop() {
		let i = 0
		while (i < 2) {
			this.value = ++i
			await Promise.resolve()
		}
	}

	/** Test the back edge of a postcondition loop. */
	async doLoop() {
		let i = 0
		do {
			this.value = ++i
			await Promise.resolve()
		} while (i < 2)
	}

	/** The await in the condition also separates body executions. */
	async condition() {
		let i = 0
		while (await Promise.resolve(i < 2)) {
			this.value = ++i
		}
	}

	/** Keep a repeated increment inside a suspending loop. */
	async increment() {
		for (let i = 0; i < 2; this.value++) {
			i++
			await Promise.resolve()
		}
	}

	/** Both levels repeat across the inner suspension. */
	async nested() {
		for (let i = 0; i < 2; i++) {
			this.value = i * 2 + 1
			for (let j = 0; j < 1; j++) {
				await Promise.resolve()
				this.value = i * 2 + 2
			}
			await Promise.resolve()
		}
	}

	/** Dynamic keys must keep their iteration's notification. */
	async indexed() {
		for (let i = 0; i < 2; i++) {
			this.items[i] = i + 1
			await Promise.resolve()
		}
	}

	/** Independent writes before, between and after awaits. */
	async sequential() {
		this.value = 1
		await Promise.resolve()
		this.value = 2
		await Promise.resolve()
		this.value = 3
	}

	/** Each generator resume starts a fresh synchronous segment. */
	*generate() {
		for (let i = 1; i <= 2; i++) {
			this.value = i
			yield i
		}
	}

	/** A nested autonomous function must not inhibit synchronous batching. */
	sync() {
		for (let i = 1; i <= 2; i++) {
			this.value = i
			void (async () => {
				await Promise.resolve()
			})()
		}
	}
}
