import {expect, test, vi} from 'vitest'
import {AsyncComputed, Effector, UpdateQueue, Watcher} from '../../web/src'
import {beginTrack, endTrack, hasSubscribers, runTracked, runUntracked, trackGet, trackGetOne, trackSetOne, untrack} from '../../web/src'


/** Independent subscribers for nested dependency collection. */
function subscriber() {
	return {iid: 1, willUpdate: vi.fn(), update: vi.fn()}
}


test('notification snapshots survive promotion, demotion and subscription changes', () => {
	let data = {}
	let a = subscriber()
	let b = subscriber()
	runTracked(a, () => trackGetOne(data, 'x'))
	runTracked(b, () => trackGetOne(data, 'x'))
	a.willUpdate.mockImplementationOnce(() => untrack(b))
	trackSetOne(data, 'x')
	trackSetOne(data, 'x')
	expect(a.willUpdate).toHaveBeenCalledTimes(2)
	expect(b.willUpdate).toHaveBeenCalledOnce()
	untrack(a)
	expect(hasSubscribers(data)).toBe(false)
})


test('the last observer can replace its subscription with a snapshot during notification', () => {
	let data = {}
	let target = subscriber()
	let next = subscriber()
	runTracked(target, () => trackGetOne(data, 'x'))

	let changed: () => boolean
	target.willUpdate.mockImplementationOnce(() => {
		untrack(target)
		let tracker = beginTrack(next)
		trackGetOne(data, '')
		endTrack()
		let snapshot = tracker.makeSnapshot()
		changed = () => tracker.compareSnapshot(snapshot)
	})

	trackSetOne(data, 'x')
	expect(changed!()).toBe(true)
	expect(next.willUpdate).not.toHaveBeenCalled()
	untrack(next)
})


test('a wildcard snapshot advances after the last observer unsubscribes', () => {
	let data = {}
	let target = subscriber()
	let tracker = beginTrack(target)
	trackGetOne(data, '')
	endTrack()
	let snapshot = tracker.makeSnapshot()
	untrack(target)
	expect(hasSubscribers(data)).toBe(false)
	expect(tracker.compareSnapshot(snapshot)).toBe(false)
	trackSetOne(data, 'other')
	expect(tracker.compareSnapshot(snapshot)).toBe(true)
	expect(target.willUpdate).not.toHaveBeenCalled()
})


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


test('a failed nested render restores both suspended and active tracking', () => {
	let outer = subscriber()
	let inner = subscriber()
	let data = {}

	runTracked(outer, () => {
		trackGetOne(data, 'before')
		runUntracked(() => {
			expect(() => runTracked(inner, () => {
				trackGetOne(data, 'failed')
				throw new Error('render failed')
			})).toThrow('render failed')
			trackGetOne(data, 'ignored')
		})
		trackGetOne(data, 'after')
	})
	trackGetOne(data, 'outside')

	expect(hasSubscribers(data, 'before')).toBe(true)
	expect(hasSubscribers(data, 'after')).toBe(true)
	expect(hasSubscribers(data, 'failed')).toBe(false)
	expect(hasSubscribers(data, 'ignored')).toBe(false)
	expect(hasSubscribers(data, 'outside')).toBe(false)
	untrack(outer)
	expect(hasSubscribers(data)).toBe(false)
})


test('compact reads promote without leaking failed renders or retaining stale keys', () => {
	let target = subscriber()
	let data = {x: 1, y: 2}
	let other = {}
	for (let i = 0; i < 2; i++) {
		runTracked(target, () => {
			trackGetOne(data, 'x')
			trackGetOne(data, 'y')
			trackGetOne(data, 'x')
		})
	}
	expect(() => runTracked(target, () => {
		trackGetOne(other, 'x')
		throw new Error('failed')
	})).toThrow('failed')
	expect(hasSubscribers(other)).toBe(false)
	expect(hasSubscribers(data, 'y')).toBe(true)

	let tracker = beginTrack(target)
	trackGetOne(data, 'y')
	trackGetOne(data, 'x')
	endTrack()
	expect(tracker.makeSnapshot()).toEqual([2, 1])
	runTracked(target, () => trackGetOne(data, 'x'))
	expect(hasSubscribers(data, 'y')).toBe(false)

	runTracked(target, () => {
		for (let i = 0; i < 12; i++) {
			trackGetOne(other, i)
		}
		trackGet(data, 'x', 'y')
	})
	expect(hasSubscribers(other, 0)).toBe(true)
	expect(hasSubscribers(other, 11)).toBe(true)
	expect(hasSubscribers(data, 'y')).toBe(true)
	runTracked(target, () => {})
	expect(hasSubscribers(data)).toBe(false)
	expect(hasSubscribers(other)).toBe(false)
	tracker.apply()
	expect(hasSubscribers(data, 'x')).toBe(true)
	untrack(target)
})


test('large and small captures replace subscriptions without changing earlier snapshots', () => {
	let target = subscriber()
	let rows = Array.from({length: 10}, (_, x) => ({x, y: x + 10}))
	let read = (size: number) => {
		for (let row of rows.slice(0, size)) {
			trackGetOne(row, 'x')
			trackGetOne(row, 'x')
			trackGetOne(row, 'y')
		}
	}

	let original = beginTrack(target)
	read(10)
	endTrack()
	let snapshot = original.makeSnapshot()

	for (let size of [10, 2, 10, 2, 2, 1, 6]) {
		runTracked(target, () => read(size))
		for (let [i, row] of rows.entries()) {
			expect(hasSubscribers(row, 'x')).toBe(i < size)
			expect(hasSubscribers(row, 'y')).toBe(i < size)
		}
	}

	expect(original.makeSnapshot()).toEqual(snapshot)
	untrack(target)
})


test('matching prefixes survive nested replacement, grouped reads and early termination', () => {
	let target = subscriber()
	let data = {x: 1, y: 2, z: 3}
	let read = () => {
		trackGetOne(data, 'x')
		trackGetOne(data, 'x')
		trackGetOne(data, 'y')
	}
	runTracked(target, read)
	let outer = beginTrack(target)
	read()
	runTracked(target, () => trackGetOne(data, 'z'))
	endTrack()
	expect(hasSubscribers(data, 'z')).toBe(false)
	expect(hasSubscribers(data, 'y')).toBe(true)
	expect(outer.makeSnapshot()).toEqual([1, 2])

	runTracked(target, () => {
		trackGetOne(data, 'x')
		trackGet(data, 'z')
	})
	expect(hasSubscribers(data, 'x')).toBe(true)
	expect(hasSubscribers(data, 'z')).toBe(true)
	expect(hasSubscribers(data, 'y')).toBe(false)
	runTracked(target, read)
	runTracked(target, () => trackGetOne(data, 'x'))
	expect(hasSubscribers(data, 'y')).toBe(false)
	untrack(target)
})


test('property subscription checks follow branch replacement and whole-object observers', () => {
	let target = subscriber()
	let obj = {}
	let subscriptions = () => [hasSubscribers(obj, 'a'), hasSubscribers(obj, 'b')]
	expect(subscriptions()).toEqual([false, false])
	runTracked(target, () => trackGetOne(obj, 'a'))
	expect(subscriptions()).toEqual([true, false])
	runTracked(target, () => trackGetOne(obj, 'b'))
	expect(subscriptions()).toEqual([false, true])
	runTracked(target, () => trackGetOne(obj, ''))
	expect(subscriptions()).toEqual([true, true])
	untrack(target)
	expect(subscriptions()).toEqual([false, false])
})


test('small captures switch between receivers, grouped reads and retained snapshots', () => {
	let target = subscriber()
	let a = {x: 1, y: 2}
	let b = {x: 3}
	let original = beginTrack(target)
	trackGetOne(a, 'x')
	trackGetOne(a, 'y')
	endTrack()
	runTracked(target, () => {
		trackGetOne(b, 'x')
		trackGetOne(a, 'y')
	})
	expect(hasSubscribers(a, 'x')).toBe(false)
	expect(hasSubscribers(a, 'y')).toBe(true)
	expect(hasSubscribers(b, 'x')).toBe(true)
	expect(original.makeSnapshot()).toEqual([1, 2])
	runTracked(target, () => trackGet(a, 'x', 'y'))
	expect(hasSubscribers(b)).toBe(false)
	runTracked(target, () => trackGetOne(b, 'x'))
	expect(hasSubscribers(a)).toBe(false)
	original.apply()
	expect(hasSubscribers(b)).toBe(false)
	expect(hasSubscribers(a, 'x')).toBe(true)
	untrack(target)
	expect(hasSubscribers(a)).toBe(false)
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

test('disconnecting during a read discards subscriptions and pending render waits', async () => {
	let state = {}
	let pending = Promise.withResolvers<number>()
	let callback = vi.fn()
	let effect = new Effector(() => {
		trackGetOne(state, 'effect')
		effect.disconnect()
	})
	let watcher = new Watcher(() => {
		trackGetOne(state, 'watch')
		watcher.disconnect()
		return 1
	}, callback, undefined, {immediate: true})
	let computer = new AsyncComputed(() => {
		trackGetOne(state, 'async')
		computer.disconnect()
		return pending.promise
	})

	await UpdateQueue.runUntilSettled(async () => {
		effect.connect()
		watcher.connect()
		computer.connect()
	})

	expect(hasSubscribers(state)).toBe(false)
	expect(callback).not.toHaveBeenCalled()
	pending.resolve(1)
	await pending.promise
})
