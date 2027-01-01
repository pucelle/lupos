import {afterEach, beforeEach, expect, test, vi} from 'vitest'
import * as AnimationFrame from '../../web/src/utils/animation-frame'


let frame: FrameRequestCallback


beforeEach(() => {
	vi.useFakeTimers({toFake: ['setTimeout']})
	vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
		frame = callback
		return 1
	})
})


afterEach(() => {
	vi.runAllTimers()
	vi.useRealTimers()
	vi.unstubAllGlobals()
})


test('continues the frame after a callback throws', async () => {
	let error = new Error('frame failed')
	let report = vi.spyOn(console, 'error').mockImplementation(() => {})
	let next = vi.fn()

	try {
		AnimationFrame.requestNext(() => {
			throw error
		})
		AnimationFrame.requestNext(next)
		frame(10)

		await Promise.resolve()
		await Promise.resolve()
		expect(next).toHaveBeenCalledExactlyOnceWith(10)
		expect(report).toHaveBeenCalledWith(error)
	}
	finally {
		report.mockRestore()
	}
})

test('refilling a cancelled queue keeps one microtask between callbacks', async () => {
	let calls: string[] = []
	let cancelled = AnimationFrame.requestNext(() => calls.push('cancelled'))
	frame(0)
	AnimationFrame.cancel(cancelled)

	AnimationFrame.requestCurrent(() => {
		calls.push('first')
		queueMicrotask(() => calls.push('microtask'))
	})
	AnimationFrame.requestCurrent(() => calls.push('second'))
	expect(calls).toEqual([])
	await Promise.resolve()
	expect(calls).toEqual(['first'])
	await Promise.resolve()
	expect(calls).toEqual(['first', 'microtask', 'second'])
})


test('current requests follow pending callbacks and next requests wait for a new frame', async () => {
	let calls: number[] = []
	AnimationFrame.requestCurrent(time => {
		calls.push(time)
		AnimationFrame.requestCurrent(next => calls.push(next + 2))
		AnimationFrame.requestNext(next => calls.push(next))

		queueMicrotask(() => AnimationFrame.cancel(cancelled))
	})
	let cancelled = AnimationFrame.requestNext(() => calls.push(-1))
	AnimationFrame.requestNext(time => calls.push(time + 1))
	frame(10)

	await Promise.resolve()
	await Promise.resolve()
	await Promise.resolve()
	expect(calls).toEqual([10, 11, 12])

	// A drained frame can accept more work before the timer closes it.
	AnimationFrame.requestCurrent(time => calls.push(time + 3))
	await Promise.resolve()
	expect(calls).toEqual([10, 11, 12, 13])

	vi.runAllTimers()
	frame(20)
	await Promise.resolve()
	expect(calls).toEqual([10, 11, 12, 13, 20])
})

test('a callback can cancel itself and enqueue more work in the same frame', async () => {
	let calls: number[] = []
	let id = AnimationFrame.requestNext(time => {
		AnimationFrame.cancel(id)
		calls.push(time)
		AnimationFrame.requestCurrent(next => calls.push(next))
	})

	frame(42)
	await Promise.resolve()
	expect(calls).toEqual([42])
	await Promise.resolve()
	expect(calls).toEqual([42, 42])
})
