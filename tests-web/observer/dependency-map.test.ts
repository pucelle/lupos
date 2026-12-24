import {expect, test, vi} from 'vitest'
import {DependencyMap, Subscriptions} from '../../web/src/observer/dependency-map'
import {InternalSetMap} from '../../web/src/structs/map'


test('promotes on the ninth distinct observer and keeps the Set down to five', () => {
	let subscriptions = new Subscriptions()
	let targets = Array.from({length: 9}, (_, iid) => ({iid, update() {}, willUpdate() {}}))
	for (let target of targets.slice(0, 8)) {
		subscriptions.add('x', target)
	}

	subscriptions.add('x', targets[3])
	expect(subscriptions.get('x')).toEqual(targets.slice(0, 8))

	subscriptions.add('x', targets[8])
	let promoted = subscriptions.get('x')
	expect(promoted).toEqual(new Set(targets))

	subscriptions.remove('x', targets[1])
	expect(subscriptions.get('x')).toBe(promoted)
	subscriptions.add('x', targets[1])
	expect(subscriptions.get('x')).toBe(promoted)

	for (let index of [0, 2, 3, 4]) {
		subscriptions.remove('x', targets[index])
	}
	expect(subscriptions.get('x')).toBe(promoted)

	subscriptions.remove('x', targets[6])
	expect(subscriptions.get('x')).toEqual([targets[5], targets[7], targets[8], targets[1]])

	subscriptions.remove('x', targets[6])
	subscriptions.remove('x', targets[7])
	subscriptions.remove('x', targets[5])
	expect(subscriptions.get('x')).toEqual([targets[8], targets[1]])
	subscriptions.remove('x', targets[8])
	expect(subscriptions.get('x')).toBe(targets[1])
	subscriptions.remove('x', targets[1])
	expect(subscriptions.has('x')).toBe(false)
})


test('stable dependencies skip reverse writes while replacements update both sides', () => {
	let map = new DependencyMap()
	let target = {iid: 1, willUpdate: vi.fn(), update: vi.fn()}
	let a = {}
	let b = {}

	/** Each render produces fresh sets, possibly in a different order. */
	function apply(receiver: object, ...keys: string[]) {
		let deps = new InternalSetMap<object, PropertyKey>()
		for (let key of keys) {
			deps.add(receiver, key)
		}
		map.apply(target, deps)
	}

	apply(a, 'x', 'y')
	let subscriptions = map.getSubscriptions(a)!
	let add = vi.spyOn(subscriptions, 'add')
	apply(a, 'y', 'x')
	expect(add).not.toHaveBeenCalled()
	apply(a, 'x', 'z')
	expect(add).toHaveBeenCalledOnce()
	expect(subscriptions.get('x')).toBe(target)
	expect(subscriptions.has('y')).toBe(false)
	expect(subscriptions.get('z')).toBe(target)
	apply(a, 'z')
	expect(add).toHaveBeenCalledOnce()
	apply(b, 'z')
	expect(map.getSubscriptions(a)).toBeUndefined()
	expect(map.getSubscriptions(b)?.get('z')).toBe(target)
	apply(b)
	expect(map.getSubscriptions(b)).toBeUndefined()
	apply(a, 'x')
	expect(map.getSubscriptions(a)?.get('x')).toBe(target)
	map.deleteUpdatable(target)
	expect(map.getSubscriptions(a)).toBeUndefined()
})


test('advances the snapshot once per write after notifying matching observers', () => {
	let map = new DependencyMap()
	let obj = {}
	let key = Symbol()
	let subscriptions = map.ensureSubscriptions(obj)
	let versions: number[] = []
	let target = {iid: 1, update() {}, willUpdate() { versions.push(subscriptions.version!) }}
	let wildcard = {iid: 2, update() {}, willUpdate: vi.fn()}

	subscriptions.version = 0
	map.applySequence(target, [obj, 'x', obj, key])
	map.applySequence(wildcard, [obj, ''])

	map.notifyOne(obj, key)
	map.notify(obj, ['x'])
	map.notify(obj, [key, 'x', key])
	map.notify(obj, [])
	map.notifyOne(obj, '')

	expect(versions).toEqual([0, 1, 2, 4])
	expect(wildcard.willUpdate).toHaveBeenCalledTimes(5)
	expect(subscriptions.version).toBe(5)
})


test('a grouped write advances a replacement snapshot only in the notifying map', () => {
	let map = new DependencyMap()
	let other = new DependencyMap()
	let obj = {}
	let target = {
		iid: 1,
		update() {},
		willUpdate() {
			map.deleteUpdatable(target)
			map.ensureSubscriptions(obj).version = 0
		},
	}

	other.ensureSubscriptions(obj).version = 0
	map.applySequence(target, [obj, 'x', obj, 'y'])
	map.notify(obj, ['x', 'y'])

	expect(map.getSubscriptions(obj)?.version).toBe(1)
	expect(other.getSubscriptions(obj)?.version).toBe(0)
})
