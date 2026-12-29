import {describe, expect, it, vi} from 'vitest'
import {PropsBindingBase} from '../../web/src'


/** Represents a target for testing property updates without a renderer. */
class Inputs extends PropsBindingBase<{value: string}> {
	constructor(target: {value: string}) {
		super(target, false)
	}
}


describe('property bag writes', () => {
	it('leaves omitted keys and external edits alone without a disposal hook', () => {
		let target = {value: 'original'}
		let binding = new Inputs(target)
		binding.update({value: 'applied'})
		binding.update({})
		expect(target.value).toBe('applied')

		target.value = 'edited'
		binding.update(null)
		binding.update(undefined)
		expect(target.value).toBe('edited')
		expect(binding).not.toHaveProperty('dispose')
	})

	it('compares with the live target and forwards mutable objects to snapshotting setters', () => {
		let target = document.createElement('input')
		Inputs.$set(target, 'value', 'a', false)
		target.value = 'edited'
		Inputs.$set(target, 'value', 'a', false)
		expect(target.value).toBe('a')

		let write = vi.fn()
		let value = {grow: 1}
		let element = Object.defineProperty({}, 'layout', {get: () => value, set: write})
		Inputs.$set(element, 'layout', value, false)
		value.grow++
		Inputs.$set(element, 'layout', value, false)
		expect(write).toHaveBeenCalledTimes(2)
	})

	it('rejects invalid properties even when the input type was bypassed', () => {
		let target = {method() {}, _internal: false}
		for (let key of ['missing', 'method', '_internal', 'constructor']) {
			expect(() => Inputs.$set(target, key, 1, false)).toThrow(TypeError)
		}
	})
})
