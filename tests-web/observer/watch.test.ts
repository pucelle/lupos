import {trackGet, trackSet, UpdateQueue, Watcher, MultiWatcher} from '../../web/src'
import { describe, it, expect, vi} from 'vitest'


describe('Test watch', () => {

	it('Test watch', async () => {
		let a = {b: 1}
		let fn = vi.fn()
		let callback = vi.fn()

		let watch = new Watcher(() => {
			trackGet(a, 'b')
			fn()
			return a.b
		}, callback)
		watch.connect()
		await UpdateQueue.untilComplete()
		
		a.b = 2
		trackSet(a, 'b')
		await UpdateQueue.untilComplete()
		expect(fn).toHaveBeenCalledTimes(2)
		expect(callback).toHaveBeenCalledTimes(1)

		watch.disconnect()
		a.b = 3
		trackSet(a, 'b')
		await UpdateQueue.untilComplete()
		expect(fn).toHaveBeenCalledTimes(2)
		expect(callback).toHaveBeenCalledTimes(1)

		// Refresh after re-connected
		watch.connect()
		await UpdateQueue.untilComplete()
		expect(fn).toHaveBeenCalledTimes(3)
		expect(callback).toHaveBeenCalledTimes(2)

		// No need to refresh since no dependency has changed
		watch.disconnect()
		a.b = 3
		watch.connect()
		await UpdateQueue.untilComplete()
		expect(fn).toHaveBeenCalledTimes(4)
		expect(callback).toHaveBeenCalledTimes(2)
	})


	it('Test watch immediately', async () => {
		let a = {b: 1}
		let fn = vi.fn()

		let watch = new Watcher(() => {
			trackGet(a, 'b')
			return a.b
		}, fn, null, {immediate: true})
		watch.connect()
		
		await UpdateQueue.untilComplete()
		expect(fn).toHaveBeenCalledTimes(1)

		a.b = 2
		trackSet(a, 'b')
		await UpdateQueue.untilComplete()
		expect(fn).toHaveBeenCalledTimes(2)
	})


	it('keeps completed watchers stopped across reconnection', async () => {
		let state = {value: 0}
		let read = (): number => {
			trackGet(state, 'value')
			return state.value
		}

		for (let options of [{once: true}, {untilTrue: true}]) {
			state.value = 0
			let single = vi.fn()
			let multiple = vi.fn()
			let watchers = [
				new Watcher(read, single, null, options),
				new MultiWatcher([read], multiple, null, options),
			]

			for (let watcher of watchers) {
				watcher.connect()
			}

			await UpdateQueue.untilComplete()
			state.value = 1
			trackSet(state, 'value')
			await UpdateQueue.untilComplete()

			for (let watcher of watchers) {
				watcher.disconnect()
				watcher.connect()
			}

			state.value = 2
			trackSet(state, 'value')
			await UpdateQueue.untilComplete()
			expect(single).toHaveBeenCalledOnce()
			expect(multiple).toHaveBeenCalledOnce()
		}
	})

	it('Test watch once', async () => {
		let a = {b: 1}
		let fn = vi.fn()

		let watch = new Watcher(() => {
			trackGet(a, 'b')
			return a.b
		}, fn, null, {once: true})

		watch.connect()
		await UpdateQueue.untilComplete()

		a.b = 2
		trackSet(a, 'b')
		await UpdateQueue.untilComplete()
		expect(fn).toHaveBeenCalledTimes(1)

		a.b = 3
		trackSet(a, 'b')
		await UpdateQueue.untilComplete()
		expect(fn).toHaveBeenCalledTimes(1)
	})


	it('Test watch until', async () => {
		let a = {b: 0}
		let fn = vi.fn()

		let watch = new Watcher(() => {
			trackGet(a, 'b')
			return a.b
		}, fn, null, {untilTrue: true})
		watch.connect()

		a.b = 0
		trackSet(a, 'b')
		await UpdateQueue.untilComplete()
		expect(fn).toHaveBeenCalledTimes(0)

		a.b = 1
		trackSet(a, 'b')
		await UpdateQueue.untilComplete()
		expect(fn).toHaveBeenCalledTimes(1)
	})

	it('stops a multi-watcher after its first callback or when all values are truthy', async () => {
		let state = {x: 0, y: 0}
		let getters = (['x', 'y'] as const).map(key => () => {
			trackGet(state, key)
			return state[key]
		})
		let once = vi.fn()
		let ready = vi.fn()
		new MultiWatcher(getters, once, null, {once: true}).connect()
		new MultiWatcher(getters, ready, null, {untilTrue: true}).connect()
		await UpdateQueue.untilComplete()

		for (let key of ['x', 'y', 'y'] as const) {
			state[key]++
			trackSet(state, key)
			await UpdateQueue.untilComplete()
		}

		expect(once).toHaveBeenCalledTimes(1)
		expect(ready).toHaveBeenCalledTimes(2)
		expect(ready).toHaveBeenLastCalledWith([1, 1], [1, 0])
	})

	it('waits for asynchronous multi-watcher callbacks during a server render', async () => {
		let done = false
		let watcher = new MultiWatcher([() => 1], async () => {
			await new Promise(resolve => setTimeout(resolve, 10))
			done = true
		}, null, {immediate: true, once: true})

		await UpdateQueue.runUntilSettled(async () => watcher.connect())
		expect(done).toBe(true)
	})

	it('Test watch multiple', async () => {
		let a = {b: 0, c: 0}
		let fn = vi.fn()

		let watch = new MultiWatcher([
			() => {
				trackGet(a, 'b')
				return a.b
			},
			() => {
				trackGet(a, 'c')
				return a.c
			}
		], fn, null)
		watch.connect()

		a.b = 0
		a.c = 0
		trackSet(a, 'b', 'c')
		await UpdateQueue.untilComplete()
		expect(fn).toHaveBeenCalledTimes(0)

		a.b = 1
		trackSet(a, 'b')
		await UpdateQueue.untilComplete()
		expect(fn).toHaveBeenCalledTimes(1)

		a.c = 1
		trackSet(a, 'c')
		await UpdateQueue.untilComplete()
		expect(fn).toHaveBeenCalledTimes(2)

		a.b = 2
		a.c = 2
		trackSet(a, 'b', 'c')
		await UpdateQueue.untilComplete()
		expect(fn).toHaveBeenCalledTimes(3)
	})
})
