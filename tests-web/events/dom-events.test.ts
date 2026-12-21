import {DOMEvents} from '../../web/src'
import { describe, it, expect, vi} from 'vitest'


describe('Test EventFirer', () => {

	it('on & off for click', () => {
		let div = document.createElement('div')
		let fn = vi.fn()
	
		DOMEvents.on(div, 'click', fn)
		div.click()
		expect(fn).toHaveBeenCalled()
		DOMEvents.off(div, 'click', fn)

		div.click()
		expect(fn).toHaveBeenCalledTimes(1)
	})


	it('disposes only its own delegated and native registrations after detachment', () => {
		let el = document.body.appendChild(document.createElement('div'))
		let scope = {}
		let handler = vi.fn()
		let handlers = {click: handler, pointermove: handler}
		let first = DOMEvents.onMany(el, handlers, scope)
		let second = DOMEvents.onMany(el, handlers, scope)
		el.click()
		el.dispatchEvent(new Event('pointermove'))
		expect(handler).toHaveBeenCalledTimes(4)
		expect(handler.mock.contexts).toEqual([scope, scope, scope, scope])

		first()
		first()
		el.click()
		el.dispatchEvent(new Event('pointermove'))
		expect(handler).toHaveBeenCalledTimes(6)
		el.remove()
		second()
		document.body.appendChild(el)
		el.click()
		el.dispatchEvent(new Event('pointermove'))
		expect(handler).toHaveBeenCalledTimes(6)
		el.remove()
	})

	it('remembers capture after option changes and cleans up pending once listeners', () => {
		let el = document.createElement('div')
		let handler = vi.fn()
		let options = {capture: true, once: true}
		let dispose = DOMEvents.onMany(el, {click: handler, pointermove: handler}, null, options)
		options.capture = false
		el.click()
		el.click()
		expect(handler).toHaveBeenCalledTimes(1)
		expect(handler.mock.contexts[0]).toBe(el)

		dispose()
		el.dispatchEvent(new Event('pointermove'))
		expect(handler).toHaveBeenCalledTimes(1)
	})

	it('once for click', () => {
		let div = document.createElement('div')
		let fn = vi.fn()

		DOMEvents.once(div, 'click', fn)
		div.click()
		expect(fn).toHaveBeenCalled()

		div.click()
		expect(fn).toHaveBeenCalledTimes(1)
	})

	it('once is removed even when its handler throws', () => {
		let div = document.createElement('div')
		let fn = vi.fn(() => {
			throw new Error('failed')
		})

		DOMEvents.once(div, 'click', fn)
		expect(() => div.click()).toThrow('failed')
		expect(() => div.click()).not.toThrow()
		expect(fn).toHaveBeenCalledTimes(1)
	})

	
	it('mouseenter & mouseleave', () => {
		let div = document.createElement('div')
		let fn1 = vi.fn()
		let fn2 = vi.fn()

		DOMEvents.once(div, 'mouseenter', fn1)
		DOMEvents.once(div, 'mouseleave', fn2)

		let e1 = new Event('mouseenter')
		div.dispatchEvent(e1)
		expect(fn1).toHaveBeenCalledTimes(1)

		let e2 = new Event('mouseleave')
		div.dispatchEvent(e2)
		expect(fn2).toHaveBeenCalledTimes(1)
	})
})
