import {expect, test, vi} from 'vitest'
import {DependencyMap} from '../../web/src/observer/dependency-map'
import {InternalSetMap} from '../../web/src/structs/map'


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
	expect(subscriptions.has('x', target)).toBe(true)
	expect(subscriptions.has('y', target)).toBe(false)
	expect(subscriptions.has('z', target)).toBe(true)
	apply(a, 'z')
	expect(add).toHaveBeenCalledOnce()
	apply(b, 'z')
	expect(map.getSubscriptions(a)).toBeUndefined()
	expect(map.getSubscriptions(b)?.has('z', target)).toBe(true)
	apply(b)
	expect(map.getSubscriptions(b)).toBeUndefined()
	apply(a, 'x')
	expect(map.getSubscriptions(a)?.has('x', target)).toBe(true)
	map.deleteUpdatable(target)
	expect(map.getSubscriptions(a)).toBeUndefined()
})
