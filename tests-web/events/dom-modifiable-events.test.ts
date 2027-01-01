import {DOMModifiableEvents, EventModifiers} from '../../web/src'
import {describe, expect, it, vi} from 'vitest'


describe('EventModifiers', () => {
	it('shares immutable settings while preserving the original modifier list', () => {
		let names = EventModifiers.prepareStatic('left', 'self', 'once')
		expect(names).toEqual(['left', 'self', 'once'])
		expect(names.prepared).toEqual(EventModifiers.prepare(names))
		expect(Object.isFrozen(names)).toBe(true)
		expect(Object.isFrozen(names.prepared)).toBe(true)
		expect(names.slice()).not.toHaveProperty('prepared')
	})
})


describe('DOMModifiableEvents', () => {
	it('consumes the once option only after filters match, before a recursive dispatch', () => {
		for (let options of [{delegate: true}, {delegate: false}, {capture: true}]) {
			let parent = document.createElement('div')
			let child = document.createElement('button')
			parent.append(child)
			document.body.append(parent)
			let settings = Object.freeze({...options, once: true})
			let handler = vi.fn(() => parent.dispatchEvent(new MouseEvent('click', {bubbles: true})))
			DOMModifiableEvents.on(parent, 'click', ['self', 'left'], handler, null, settings)

			child.click()
			parent.dispatchEvent(new MouseEvent('click', {button: 2, bubbles: true}))
			expect(handler).not.toHaveBeenCalled()
			parent.click()
			parent.click()
			expect(handler).toHaveBeenCalledOnce()
			parent.remove()
		}
	})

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

	it('filters pointer aliases and control keys before consuming once', () => {
		let el = document.createElement('div')
		let handler = vi.fn()
		DOMModifiableEvents.on(el, 'pointermove', ['native', 'main', 'secondary', 'Ctrl+', 'once'], handler)

		for (let button of [1, -1, 2, 0]) {
			el.dispatchEvent(new MouseEvent('pointermove', {button, ctrlKey: true}))
		}
		expect(handler).toHaveBeenCalledOnce()
		expect(handler.mock.calls[0][0].button).toBe(2)
	})

	it('matches a wheel direction regardless of its position among modifiers', () => {
		let el = document.createElement('div')
		let handler = vi.fn()
		DOMModifiableEvents.on(el, 'wheel', ['native', 'Ctrl+', 'down', 'once'], handler)

		for (let deltaY of [-1, 0, 1, 2]) {

			// Happy DOM omits inherited mouse fields when constructing a `WheelEvent`.
			let event = new WheelEvent('wheel', {deltaY})
			Object.defineProperty(event, 'ctrlKey', {value: true})
			el.dispatchEvent(event)
		}
		expect(handler).toHaveBeenCalledOnce()
		expect(handler.mock.calls[0][0].deltaY).toBe(1)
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
