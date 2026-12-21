import {expect, test, vi} from 'vitest'
import {beginTrack, endTrack, hasSubscribers, runTracked, runUntracked, trackGetOne, untrack} from '../../web/src'


/** Independent subscribers for nested dependency collection. */
function subscriber() {
	return {iid: 1, willUpdate: vi.fn(), update: vi.fn()}
}


test('untracked reads restore nested trackers after a throw', () => {
	let outer = subscriber()
	let inner = subscriber()
	let child = subscriber()
	let data = {}
	runTracked(outer, () => {
		runTracked(inner, () => {
			expect(() => runUntracked(() => {
				runTracked(child, () => trackGetOne(data, 'child'))
				trackGetOne(data, 'ignored')
				throw new Error('failed')
			})).toThrow('failed')
			trackGetOne(data, 'inner')
		})
		trackGetOne(data, 'outer')
	})
	expect(hasSubscribers(data, 'ignored')).toBe(false)
	expect(hasSubscribers(data, 'child')).toBe(true)
	expect(hasSubscribers(data, 'outer')).toBe(true)
	untrack(outer)
	expect(hasSubscribers(data, 'inner')).toBe(true)
	untrack(inner)
	untrack(child)
	expect(hasSubscribers(data)).toBe(false)
	runTracked(child, () => trackGetOne(data, ''))
	expect(hasSubscribers(data, 'anything')).toBe(true)
	untrack(child)
})


test('snapshot accessors do not leak into an enclosing tracker', () => {
	let a = subscriber()
	let b = subscriber()
	let source = {}
	let holder = {
		get size() {
			trackGetOne(source, 'hidden')
			return 2
		},
	}
	let tracker = beginTrack(a)
	trackGetOne(holder, 'size')
	endTrack()
	runTracked(b, () => {
		expect(tracker.compareSnapshot(tracker.makeSnapshot())).toBe(false)
	})
	expect(hasSubscribers(source)).toBe(false)
	untrack(a)
})
