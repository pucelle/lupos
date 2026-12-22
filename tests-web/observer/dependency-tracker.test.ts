import {beginTrack, endTrack, trackGet, trackGetOne, trackSet, trackSetOne, runTracked, untrack} from '../../web/src'
import { describe, it, expect, vi} from 'vitest'


describe('Test DependencyTracker', () => {

	it('shares key, wildcard and snapshot behavior across single and grouped tracking', () => {
		let obj = {a: 0, b: 0}
		let observer = {iid: 0, willUpdate: vi.fn(), update: vi.fn()}
		let tracker = beginTrack(observer)
		trackGetOne(null, 'a')
		trackGetOne(undefined, 'b')
		trackGetOne(obj, '')
		endTrack()

		let snapshot = tracker.makeSnapshot()
		trackSetOne(obj, 'a')
		expect(tracker.compareSnapshot(snapshot)).toBe(true)
		expect(observer.willUpdate).toHaveBeenCalledTimes(1)

		trackSet(obj, 'a', 'b')
		expect(observer.willUpdate).toHaveBeenCalledTimes(2)

		beginTrack(observer)
		trackGet(obj, 'a', 'b')
		endTrack()
		trackSetOne(obj, '')
		expect(observer.willUpdate).toHaveBeenCalledTimes(3)
	})

	it('notifies overlapping exact, symbolic and wildcard keys once per operation', () => {
		let obj = {}
		let key = Symbol()
		let observer = {iid: 0, willUpdate: vi.fn(), update: vi.fn()}
		let other = {iid: 1, willUpdate: vi.fn(), update: vi.fn()}
		runTracked(observer, () => trackGet(obj, 'x', key, ''))
		runTracked(other, () => trackGet(obj, key, 'y'))

		trackSetOne(obj, 'x')
		expect(observer.willUpdate).toHaveBeenCalledTimes(1)
		expect(other.willUpdate).not.toHaveBeenCalled()
		trackSet(obj, 'x', key, key, 'y')
		trackSet(obj, 'y', '', key)
		trackSetOne(obj, '')
		expect(observer.willUpdate).toHaveBeenCalledTimes(4)
		expect(other.willUpdate).toHaveBeenCalledTimes(3)
	})

	it('preserves key order before expanding a wildcard write', () => {
		let obj = {}
		let order: string[] = []
		for (let [iid, key] of ['a', '', 'b', 'c'].entries()) {
			let observer = {
				iid,
				willUpdate() {
					order.push(key)
				},
				update() {},
			}
			runTracked(observer, () => trackGetOne(obj, key))
		}

		trackSet(obj, 'c', 'b', 'c')
		expect(order).toEqual(['c', 'b', ''])

		order.length = 0
		trackSet(obj, 'c', '', 'b')
		expect(order).toEqual(['c', 'a', '', 'b'])

		order.length = 0
		trackSet(obj, '', 'c')
		expect(order).toEqual(['a', '', 'b', 'c'])

		order.length = 0
		trackSet(obj)
		expect(order).toEqual([''])
	})

	it('isolates nested writes and snapshots the current grouped notification', () => {
		let obj = {}
		let order: number[] = []
		let first = {iid: 0, willUpdate() {
			order.push(1)
			untrack(second)
			trackSetOne(obj, 'nested')
		}, update() {}}
		let second = {iid: 1, willUpdate() { order.push(2) }, update() {}}
		let nested = {iid: 2, willUpdate() { order.push(3) }, update() {}}
		runTracked(first, () => trackGet(obj, 'x', 'y'))
		runTracked(second, () => trackGet(obj, 'x', 'y'))
		runTracked(nested, () => trackGetOne(obj, 'nested'))

		trackSet(obj, 'x', 'y')
		trackSet(obj, 'x', 'y')
		expect(order).toEqual([1, 3, 2, 1, 3])
	})

	it('does not revisit a single-key subscriber reattached during notification', () => {
		let obj = {}
		let calls = 0
		let first = {iid: 1, update() {}, willUpdate() {
			if (++calls === 1) {
				untrack(first)
				runTracked(first, () => trackGetOne(obj, 'x'))
			}
		}}
		let second = {iid: 2, update() {}, willUpdate: vi.fn()}
		runTracked(first, () => trackGetOne(obj, 'x'))
		runTracked(second, () => trackGetOne(obj, 'x'))
		trackSetOne(obj, 'x')
		expect(calls).toBe(1)
		expect(second.willUpdate).toHaveBeenCalledTimes(1)
	})

	it('keeps the current notification stable when a callback shrinks a Set to an array', () => {
		let obj = {}
		let order: number[] = []
		let targets = Array.from({length: 9}, (_, iid) => ({
			iid,
			update() {},
			willUpdate() {
				order.push(iid)
				if (iid === 0) {
					for (let target of targets.slice(1, 6)) {
						untrack(target)
					}
				}
			},
		}))

		for (let target of targets) {
			runTracked(target, () => trackGet(obj, 'x', 'y'))
		}

		trackSetOne(obj, 'x')
		expect(order).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8])
		order.length = 0
		trackSet(obj, 'y', 'x', '')
		expect(order).toEqual([0, 6, 7, 8])
	})

	it('recognizes individual observers that extend Array or Set', () => {
		for (let collection of [[], new Set()]) {
			let obj = {}
			let first = Object.assign(collection, {iid: 1, update() {}, willUpdate: vi.fn()})
			let second = {iid: 2, update() {}, willUpdate: vi.fn()}
			runTracked(first, () => trackGetOne(obj, 'x'))
			trackSetOne(obj, 'x')
			runTracked(second, () => trackGetOne(obj, 'x'))
			trackSetOne(obj, 'x')
			untrack(second)
			trackSet(obj, 'x', 'y')
			expect(first.willUpdate).toHaveBeenCalledTimes(3)
			expect(second.willUpdate).toHaveBeenCalledOnce()
			untrack(first)
		}
	})

	it('Test DependencyTracker APIs', () => {
		class A {
			iid = 0
			key!: {b: number, c: number[]}
			willUpdate = vi.fn()
			update = vi.fn()
		}
	
		let a = new A()
		a.key = {b: 1, c: [1]}
		a.willUpdate()

		function reCapture() {
			beginTrack(a)

			a.key.b
			trackGet(a, 'key')
			trackGet(a.key, 'b')

			a.key.c.length
			trackGet(a, 'key')
			trackGet(a.key, 'c')
			trackGet(a.key.c, '')

			endTrack()
		}

		reCapture()
		a.key.b = 2
		trackSet(a.key, 'b')
		expect(a.willUpdate).toHaveBeenCalledTimes(2)

		reCapture()
		a.key.c = [2]
		trackSet(a.key, 'c')
		expect(a.willUpdate).toHaveBeenCalledTimes(3)

		reCapture()
		a.key.c[0] = 3
		trackSet(a.key.c, '')
		expect(a.willUpdate).toHaveBeenCalledTimes(4)

		reCapture()
		a.key.c.push(3)
		trackSet(a.key.c, '')
		expect(a.willUpdate).toHaveBeenCalledTimes(5)
	})
})