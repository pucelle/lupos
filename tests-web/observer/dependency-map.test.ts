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
