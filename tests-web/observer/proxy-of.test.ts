import {beginTrack, endTrack, Computed, proxyOf, UpdateQueue} from '../../web/src'
import { describe, it, expect, vi} from 'vitest'


describe('Test proxyOf', () => {
	
	it('accepts records with a missing or shadowed toString method', () => {
		let record = Object.assign(Object.create(null), {value: 1})
		expect(proxyOf(record).value).toBe(1)
		expect(proxyOf({toString: 2}).toString).toBe(2)
	})

	it('tracks reads and writes through accessor receivers', async () => {
		let state = proxyOf({
			x: 2,
			get double(): number {
				return this.x * 2
			},
			set double(value: number) {
				this.x = value / 2
			},
		})

		let double = Computed.getter(() => state.double)
		let x = Computed.getter(() => state.x)
		expect(double()).toBe(4)
		state.x = 4
		await UpdateQueue.untilComplete()
		expect(double()).toBe(8)
		expect(x()).toBe(4)

		state.double = 16
		await UpdateQueue.untilComplete()
		expect(x()).toBe(8)
	})

	it('preserves array coercion and keeps valueOf writes observable', async () => {
		let array = proxyOf([1, 2])
		let first = Computed.getter(() => array[0])
		expect(String(array)).toBe('1,2')
		let receiver = array.valueOf() as number[]
		expect(receiver).toBe(array)
		expect(first()).toBe(1)

		receiver[0] = 9
		await UpdateQueue.untilComplete()
		expect(first()).toBe(9)
	})

	it('reports length changes when an undefined element extends an array', () => {
		let array = proxyOf([] as (number | undefined)[])
		let observer = {iid: 0, willUpdate: vi.fn(), update: () => {}}
		beginTrack(observer)
		array.length
		endTrack()

		array[4] = undefined
		expect(observer.willUpdate).toHaveBeenCalledOnce()
	})

	it('Test proxyOf', () => {
		let a = proxyOf({b: 1, c: [1]})

		let updatable = {
			iid: 0,
			willUpdate: vi.fn(),
			update: () => {},
		}

		function reCapture() {
			beginTrack(updatable)
			a.b
			a.c.length

			// To pass this test,
			// Must change `TwoWaySetMap` to `TwoWaySetWeakMap` at `dependency-capturer.ts`.
			// Because jest env doesn't allow symbol as weak keys.
			// Don't forget to change it back after test finished.
			endTrack()
		}

		reCapture()
		a.b = 2
		expect(updatable.willUpdate).toHaveBeenCalledTimes(1)

		reCapture()
		a.b = 2
		expect(updatable.willUpdate).toHaveBeenCalledTimes(1)

		reCapture()
		a.c = [2]
		expect(updatable.willUpdate).toHaveBeenCalledTimes(2)

		reCapture()
		a.c[0] = 3
		expect(updatable.willUpdate).toHaveBeenCalledTimes(3)

		reCapture()
		a.c.push(3)
		expect(updatable.willUpdate).toHaveBeenCalledTimes(4)
	})


	it('Test proxyOf comparsion', () => {
		let a = {}
		let b = proxyOf(a)

		expect(a === b).toEqual(false)
		expect(proxyOf(b) === b).toEqual(true)
	})

	it('supports array pop, shift, and splice with standard semantics', () => {
		let a = proxyOf([{id: 1}, {id: 2}, {id: 3}])

		expect(a.pop()!.id).toBe(3)
		expect(a.shift()!.id).toBe(1)
		a.splice(0, 0, {id: 4}, {id: 5})

		expect(a.map(item => item.id)).toEqual([4, 5, 2])
	})

	it('notifies once for each array mutation', () => {
		let a = proxyOf([1, 2, 3])
		let updatable = {
			iid: 0,
			willUpdate: vi.fn(),
			update: () => {},
		}

		beginTrack(updatable)
		a.length
		endTrack()

		a.pop()
		a.shift()
		a.splice(0, 0, 4, 5)

		expect(updatable.willUpdate).toHaveBeenCalledTimes(3)
	})

	it('supports Map and Set methods and only notifies for mutations', () => {
		let map = proxyOf(new Map<string, {value: number}>())
		let set = proxyOf(new Set<string>())
		let updatable = {
			iid: 0,
			willUpdate: vi.fn(),
			update: () => {},
		}

		beginTrack(updatable)
		map.get('item')
		set.has('item')
		endTrack()

		map.set('item', {value: 1})
		set.add('item')
		expect(updatable.willUpdate).toHaveBeenCalledTimes(2)
		expect(map.get('item')!.value).toBe(1)
		expect(map.size).toBe(1)
		expect(set.has('item')).toBe(true)

		map.set('item', map.get('item')!)
		set.add('item')
		expect(updatable.willUpdate).toHaveBeenCalledTimes(2)

		map.delete('item')
		set.delete('item')
		expect(updatable.willUpdate).toHaveBeenCalledTimes(4)
	})

	it('tracks Map and Set iteration', () => {
		let map = proxyOf(new Map([['item', 1]]))
		let set = proxyOf(new Set(['item']))
		let updatable = {
			iid: 0,
			willUpdate: vi.fn(),
			update: () => {},
		}

		beginTrack(updatable)
		;[...map]
		;[...set]
		endTrack()

		map.set('other', 2)
		set.add('other')
		expect(updatable.willUpdate).toHaveBeenCalledTimes(2)
	})
})
