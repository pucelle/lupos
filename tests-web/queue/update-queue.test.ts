import {UpdateQueue} from '../../web/src'
import {describe, it, expect, vi} from 'vitest'


describe('Test UpdateQueue', () => {

	it('accepts a drained tail again while suppressing consecutive duplicates', async () => {
		let calls = 0
		let task = {
			iid: 1,
			willUpdate() {},
			update() {
				if (++calls === 1) {
					UpdateQueue.enqueue(task)
					UpdateQueue.enqueue(task)
				}
			},
		}
		UpdateQueue.enqueue(task)
		UpdateQueue.enqueue(task)
		await UpdateQueue.untilComplete()
		expect(calls).toBe(2)
	})

	it('selects each synchronous update once, including out-of-order work', async () => {
		let head = vi.spyOn(UpdateQueue.heap, 'getHead')
		let order: number[] = []
		try {
			for (let iid of [3, 1, 2]) {
				UpdateQueue.enqueue({
					iid,
					willUpdate() {},
					update() {
						order.push(iid)
					},
				})
			}

			await UpdateQueue.untilComplete()
			expect(order).toEqual([1, 2, 3])
			expect(head).toHaveBeenCalledTimes(3)
		}
		finally {
			head.mockRestore()
		}
	})

	it('selects a fresh head when earlier work arrives during a decorator wait', async () => {
		let order: number[] = []
		let tasks = [1, 2].map(iid => ({
			iid,
			willUpdate() {},
			update() {
				order.push(iid)
			},
		}))

		UpdateQueue.enqueue({
			iid: 0.5,
			willUpdate() {},
			async update() {
				order.push(0.5)
				await Promise.resolve()
				UpdateQueue.enqueue(tasks[0])
			},
		})
		UpdateQueue.enqueue(tasks[1])

		await UpdateQueue.untilComplete()
		expect(order).toEqual([0.5, 1, 2])
	})

	it('merges reentrant work with ordered updates and discards duplicates', async () => {
		let order: number[] = []
		let tasks = Array.from({length: 6}, (_, iid) => ({
			iid,
			willUpdate() {},
			update() {
				order.push(iid)
				if (order.length === 1) {
					for (let id of [4, 3, 0, 1]) {
						UpdateQueue.enqueue(tasks[id])
					}
				}
			},
		}))

		for (let id of [1, 3, 5]) {
			UpdateQueue.enqueue(tasks[id])
		}

		await UpdateQueue.untilComplete()
		expect(order).toEqual([1, 0, 1, 3, 4, 5])
		expect(UpdateQueue.hasPendingUpdates).toBe(false)
	})

	it('counts reentrant updates per target and resets before completion callbacks', async () => {
		let calls = 0
		let failures: number[] = []
		let item = {
			iid: 1,
			willUpdate() {},
			update() {
				calls++
				try {
					UpdateQueue.$checkUpdateLimit(item)
				}
				catch {
					failures.push(calls)
				}

				if (calls < 101) {
					UpdateQueue.enqueue(item)
				}
			},
		}

		UpdateQueue.enqueue(item)
		UpdateQueue.whenComplete(() => item.update())
		await UpdateQueue.untilComplete()
		expect(calls).toBe(102)
		expect(failures).toEqual([101])
	})

	it('isolates manual updates by identity and schedules their own reset', async () => {
		let first = {iid: 1, willUpdate() {}, update() {}}
		let second = {...first}

		for (let i = 0; i < 100; i++) {
			UpdateQueue.$checkUpdateLimit(first)
		}

		expect(() => UpdateQueue.$checkUpdateLimit(first)).toThrow('did not settle')
		UpdateQueue.$checkUpdateLimit(second)

		// Do not call untilComplete here, since it schedules a drain itself.
		await new Promise(resolve => requestAnimationFrame(resolve))
		UpdateQueue.$checkUpdateLimit(first)
		await UpdateQueue.untilComplete()
	})

	it('Test enqueue order', async () => {
		let v = 1

		let u1 = {
			iid: 1,
			willUpdate: () => {},
			update: () => {
				expect(v).toEqual(2)
			}
		}

		let u2 = {
			iid: 0,
			willUpdate: () => {},
			update: () => {
				expect(v).toEqual(1)
				v++
			}
		}

		UpdateQueue.enqueue(u1)
		UpdateQueue.enqueue(u2)
		expect(UpdateQueue.hasPendingUpdates).toBe(true)

		await UpdateQueue.untilComplete()
		expect(UpdateQueue.hasPendingUpdates).toBe(false)
	})

	it('remains usable after a completion callback throws', async () => {
		let errors: unknown[] = []
		let oldConsoleError = console.error
		console.error = err => errors.push(err)

		try {
			UpdateQueue.whenComplete(() => {
				throw new Error('completion failed')
			})
			await UpdateQueue.untilComplete()

			let completed = false
			UpdateQueue.whenComplete(() => completed = true)
			await UpdateQueue.untilComplete()

			expect(completed).toBe(true)
			expect(errors).toHaveLength(1)
		}
		finally {
			console.error = oldConsoleError
		}
	})
})
