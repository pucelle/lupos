import {beginTrack, endTrack, trackGet, trackGetOne, trackSet, trackSetOne} from '../../web/src'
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
		expect(observer.willUpdate).toHaveBeenCalledTimes(4)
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