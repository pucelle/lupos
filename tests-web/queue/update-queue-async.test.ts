import {describe, it, expect, vi} from 'vitest'
import {UpdateQueue} from '../../web/src/queue/update-queue'
import type {Updatable} from '../../web/src/types'


function mkUpd(iid: number, fn: () => void | Promise<void>): Updatable {
	return {
		iid,
		willUpdate: () => {},
		update: fn,
	}
}

function delay(ms = 0) {
	return new Promise<void>(res => setTimeout(res, ms))
}


describe('UpdateQueue async and sub-process', () => {
	it('keeps draining after an async observer rejects before a component', async () => {
		let report = vi.spyOn(console, 'error').mockImplementation(() => {})
		let error = new Error('observer failed')
		let update = vi.fn()

		try {
			UpdateQueue.enqueue(mkUpd(0.5, () => Promise.reject(error)))
			UpdateQueue.enqueue(mkUpd(1, update))
			await UpdateQueue.untilComplete()

			UpdateQueue.enqueue(mkUpd(2, update))
			await UpdateQueue.untilComplete()

			expect(report).toHaveBeenCalledWith(error)
			expect(update).toHaveBeenCalledTimes(2)
		}
		finally {
			report.mockRestore()
		}
	})

	it('waits for sibling components after a rejected update', async () => {
		let report = vi.spyOn(console, 'warn').mockImplementation(() => {})
		let error = new Error('component failed')
		let order: string[] = []

		try {
			UpdateQueue.enqueue(mkUpd(1, () => Promise.reject(error)))
			UpdateQueue.enqueue(mkUpd(2, async () => {
				await delay()
				order.push('sibling')
			}))

			await UpdateQueue.untilComplete()
			order.push('complete')
			expect(order).toEqual(['sibling', 'complete'])
			expect(report).toHaveBeenCalledWith(error)
		}
		finally {
			report.mockRestore()
		}
	})

	it('reports a nested rejection while an earlier component is still pending', async () => {
		let report = vi.spyOn(console, 'warn').mockImplementation(() => {})
		let error = new Error('nested update failed')

		try {
			UpdateQueue.enqueue(mkUpd(1, async () => {
				await Promise.resolve()
				UpdateQueue.enqueue(mkUpd(2, () => Promise.reject(error)))
				await delay()
			}))

			await UpdateQueue.untilComplete()
			expect(report).toHaveBeenCalledExactlyOnceWith(error)
		}
		finally {
			report.mockRestore()
		}
	})

	it('releases decorator waits after observer-only batches', async () => {
		let wait = vi.spyOn(UpdateQueue, 'waitSeveralTicks')
		try {
			let observer = mkUpd(0.5, () => Promise.resolve())
			for (let i = 0; i < 3; i++) {
				UpdateQueue.enqueue(observer)
				await UpdateQueue.untilComplete()
			}

			UpdateQueue.enqueue(mkUpd(1, () => {}))
			await UpdateQueue.untilComplete()
			expect(wait).not.toHaveBeenCalled()
		}
		finally {
			wait.mockRestore()
		}
	})

	it('awaits async update until promise resolves', async () => {
		let logs: string[] = []

		let u1 = mkUpd(1, async () => {
			logs.push('u1-updated')
		})

		UpdateQueue.enqueue(u1)
		await UpdateQueue.untilComplete()

		expect(logs).toEqual(['u1-updated'])
	})

	it('runs updates enqueued while awaiting an async update', async () => {
		let logs: string[] = []

		let u1 = mkUpd(1, async () => {
			logs.push('u1-started')
			UpdateQueue.enqueue(u2)
			await delay(0)

			logs.push('u1-ended')
		})

		let u2 = mkUpd(2, () => {
			logs.push('u2')
		})

		UpdateQueue.enqueue(u1)
		await UpdateQueue.untilComplete()
		expect(logs.join(', ')).toBe(['u1-started', 'u2', 'u1-ended'].join(', '))
	})

	it('deduplicates an update enqueued repeatedly while awaiting', async () => {
		let logs: string[] = []

		let u1 = mkUpd(1, async () => {
			logs.push('u1-started')
			await delay(0)

			UpdateQueue.enqueue(u2)
			UpdateQueue.enqueue(u2)
			logs.push('u1-ended')
		})

		let u2 = mkUpd(2, () => {
			logs.push('u2')
		})

		UpdateQueue.enqueue(u1)
		await UpdateQueue.untilComplete()
		expect(logs.join(', ')).toBe(['u1-started', 'u1-ended', 'u2'].join(', '))
	})
})
