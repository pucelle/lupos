import {DOMModifiableEvents} from '../../web/src'
import {describe, expect, it, vi} from 'vitest'


describe('DOMModifiableEvents', () => {
	it('keeps native registration local and leaves the caller options reusable', () => {
		let button = document.createElement('button')
		document.body.append(button)
		let options = Object.freeze({delegate: true})
		let native = vi.fn()
		let delegated = vi.fn()
		let scope = {}

		DOMModifiableEvents.on(button, 'click', ['native'], native, scope, options)
		DOMModifiableEvents.on(button, 'click', null, delegated, scope, options)
		button.dispatchEvent(new Event('click'))
		expect(native.mock.contexts).toEqual([scope])
		expect(delegated).not.toHaveBeenCalled()

		DOMModifiableEvents.off(button, 'click', native, scope)
		button.click()
		expect(native).toHaveBeenCalledOnce()
		expect(delegated).toHaveBeenCalledOnce()
		DOMModifiableEvents.off(button, 'click', delegated, scope)
		button.remove()
	})

	it('registers stop directly while preserving filters and once', () => {
		let parent = document.createElement('div')
		let button = document.createElement('button')
		parent.append(button)
		document.body.append(parent)
		let ancestor = vi.fn()
		let handler = vi.fn()
		parent.addEventListener('click', ancestor)
		DOMModifiableEvents.on(button, 'click', ['right', 'once', 'stop', 'prevent'], handler, null, {delegate: true})

		button.click()
		expect(handler).not.toHaveBeenCalled()
		expect(ancestor).toHaveBeenCalledOnce()

		let event = new MouseEvent('click', {button: 2, bubbles: true, cancelable: true})
		button.dispatchEvent(event)
		expect(event.defaultPrevented).toBe(true)
		expect(ancestor).toHaveBeenCalledOnce()
		button.dispatchEvent(new MouseEvent('click', {button: 2, bubbles: true}))
		expect(handler).toHaveBeenCalledOnce()
		expect(ancestor).toHaveBeenCalledTimes(2)
		parent.remove()
	})

	it('filters checked and unchecked change events', () => {
		let input = document.createElement('input')
		input.type = 'checkbox'
		let checked = vi.fn()
		let unchecked = vi.fn()

		DOMModifiableEvents.on(input, 'change', ['check'], checked)
		DOMModifiableEvents.on(input, 'change', ['uncheck'], unchecked)

		input.checked = true
		input.dispatchEvent(new Event('change'))
		expect(checked).toHaveBeenCalledTimes(1)
		expect(unchecked).not.toHaveBeenCalled()

		input.checked = false
		input.dispatchEvent(new Event('change'))
		expect(checked).toHaveBeenCalledTimes(1)
		expect(unchecked).toHaveBeenCalledTimes(1)
	})

	it('removes only the scoped once listener that matched', () => {
		let div = document.createElement('div')
		let handler = vi.fn()
		let firstScope = {name: 'first'}
		let secondScope = {name: 'second'}

		DOMModifiableEvents.on(div, 'click', ['once'], handler, firstScope)
		DOMModifiableEvents.on(div, 'click', null, handler, secondScope)

		div.click()
		div.click()

		expect(handler).toHaveBeenCalledTimes(3)
		expect(handler.mock.contexts).toEqual([firstScope, secondScope, secondScope])
	})
})
