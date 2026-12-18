import {describe, expect, it, vi} from 'vitest'
import {PropsBindingBase} from '../../web/src'


/** Paint retains ownership until its template is disposed. */
class Inputs extends PropsBindingBase<{value: string}> {
	constructor(target: {value: string}) {
		super(target, false)
	}
}


describe('compiled fixed property writes', () => {
	it('restores the first value after repeated writes and captures a new original after disposal', () => {
		let target = {value: 'original'}
		let binding = new Inputs(target)
		binding.$set('value', 'a')
		binding.$set('value', 'b')
		expect(target.value).toBe('b')
		binding.dispose()
		expect(target.value).toBe('original')

		target.value = 'edited'
		binding.$set('value', 'c')
		binding.dispose()
		expect(target.value).toBe('edited')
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
