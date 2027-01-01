import {Computed, hasSubscribers, trackGet, trackSet, UpdateQueue} from '../../web/src'
import { describe, it, expect, vi} from 'vitest'


describe('Test computed', () => {

	it('keeps a queued no-op refresh disconnected until reconnect', async () => {
		let state = {value: 1}
		let computed = new Computed(() => {
			trackGet(state, 'value')
			return state.value
		})
		expect(computed.get()).toBe(1)
		trackSet(state, 'value')
		computed.disconnect()
		await UpdateQueue.untilComplete()
		expect(hasSubscribers(state, 'value')).toBe(false)

		computed.connect()
		await UpdateQueue.untilComplete()
		expect(hasSubscribers(state, 'value')).toBe(true)
		computed.disconnect()
	})

	it('Test computed', async () => {
		class A {
			v!: number
		}

		let a = new A()
		let fn1 = vi.fn()

		let v1 = new Computed(() => {
			trackGet(a, 'v')
			fn1()
			return a.v + 1
		})

		a.v = 1
		trackSet(a, 'v')
		await UpdateQueue.untilComplete()
		expect(v1.get()).toEqual(2)
		expect(fn1).toBeCalledTimes(1)

		a.v = 2
		trackSet(a, 'v')
		await UpdateQueue.untilComplete()
		expect(v1.get()).toEqual(3)
		expect(fn1).toBeCalledTimes(2)

		// Refresh after re-connected
		v1.disconnect()
		a.v = 3
		trackSet(a, 'v')
		v1.connect()
		await UpdateQueue.untilComplete()
		expect(v1.get()).toEqual(4)
		expect(fn1).toBeCalledTimes(3)

		// No need to refresh since no dependency has changed
		v1.disconnect()
		a.v = 3
		trackSet(a, 'v')
		v1.connect()
		await UpdateQueue.untilComplete()
		expect(v1.get()).toEqual(4)
		expect(fn1).toBeCalledTimes(3)
	})
})
