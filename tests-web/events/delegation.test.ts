import {DOMEvents, DOMModifiableEvents, type DOMEventOptions} from '../../web/src'
import {afterEach, describe, expect, it, vi} from 'vitest'


/** An attached pair with an independent target for each test. */
function pair(doc = document) {
	let parent = doc.createElement('div')
	let child = doc.createElement('button')
	parent.append(child)
	doc.body.append(parent)
	return {parent, child}
}


/** Returns the shared receiver so lifetime checks do not depend on GC timing. */
function sharedReceiver(el: Element): unknown {
	let key = Object.getOwnPropertySymbols(el).find(key => key.description === 'lupos.events')!
	return Reflect.get(el, key).scope
}


afterEach(() => {
	vi.restoreAllMocks()
	document.body.replaceChildren()
})


describe('Document event delegation', () => {
	it('reuses one listener per document and type even after every target has been removed', () => {
		let root = document.implementation.createHTMLDocument()
		let {child, parent} = pair(root)
		let other = document.implementation.createHTMLDocument()
		let second = pair(other).child
		let own = vi.spyOn(child, 'addEventListener')
		let add = vi.spyOn(root, 'addEventListener')
		let remove = vi.spyOn(root, 'removeEventListener')
		let separate = vi.spyOn(other, 'addEventListener')
		let fn = vi.fn()
		for (let target of [child, parent, second]) {
			DOMEvents.on(target, 'click', fn)
		}
		expect(own).not.toHaveBeenCalled()
		expect(add.mock.calls.filter(([type]) => type === 'click')).toHaveLength(1)
		expect(separate.mock.calls.filter(([type]) => type === 'click')).toHaveLength(1)
		child.click()
		second.click()
		expect(fn.mock.contexts).toEqual([child, parent, second])

		parent.remove()
		DOMEvents.off(child, 'click', fn)
		expect(remove).not.toHaveBeenCalled()
		DOMEvents.off(parent, 'click', fn)
		DOMEvents.off(second, 'click', fn)
		root.body.append(parent)
		child.click()
		expect(fn).toHaveBeenCalledTimes(3)

		DOMEvents.once(child, 'click', fn)
		child.click()
		child.click()
		expect(fn).toHaveBeenCalledTimes(4)
		expect(add.mock.calls.filter(([type]) => type === 'click')).toHaveLength(1)
		expect(remove).not.toHaveBeenCalled()
	})

	it('follows the original event path when a native listener moves the target', () => {
		let {parent, child} = pair()
		let other = pair().parent
		let listener = vi.fn()
		DOMEvents.on(parent, 'click', listener)
		DOMEvents.on(other, 'click', listener)

		child.addEventListener('click', event => {

			// Happy DOM recomputes the path. Preserve the browser's dispatch-time snapshot.
			vi.spyOn(event, 'composedPath').mockReturnValue(event.composedPath())
			other.append(child)
		})

		child.click()
		expect(listener.mock.contexts).toEqual([parent])
	})

	it('releases the shared receiver after the last direct method is removed or promoted', () => {
		let {child} = pair()
		let first = {}
		let second = {}
		let handler = vi.fn()
		DOMEvents.on(child, 'click', handler, first)
		DOMEvents.on(child, 'mousedown', handler, first)
		DOMEvents.on(child, 'mouseup', handler, second)

		DOMEvents.off(child, 'mousedown', handler, first)
		child.click()
		expect(handler.mock.contexts).toEqual([first])

		DOMEvents.on(child, 'click', handler, second)
		DOMEvents.off(child, 'click', handler, first)
		expect(sharedReceiver(child)).not.toBe(first)
		child.click()
		child.dispatchEvent(new Event('mouseup', {bubbles: true}))
		expect(handler.mock.contexts).toEqual([first, second, second])
	})

	it('does not keep a removed or consumed receiver while another event type remains', () => {
		for (let once of [false, true]) {
			let {child} = pair()
			let receiver = {}
			let handler = vi.fn()
			DOMEvents.on(child, 'click', handler, receiver, {once})
			DOMEvents.on(child, 'mouseup', handler, {})
			if (once) {
				child.click()
			}
			else {
				DOMEvents.off(child, 'click', handler, receiver)
			}

			expect(sharedReceiver(child)).not.toBe(receiver)
		}
	})

	it('keeps delegated callbacks on the element across removal and reinsertion', () => {
		let {child, parent} = pair()
		let handler = vi.fn()
		expect(DOMEvents.on(child, 'click', handler)).toBe(true)

		child.remove()
		child.click()
		expect(handler).not.toHaveBeenCalled()
		parent.append(child)
		child.click()
		expect(handler).toHaveBeenCalledOnce()

		DOMEvents.off(child, 'click', handler)
		child.click()
		expect(handler).toHaveBeenCalledOnce()
	})

	it('leaves capture, passive, signals and explicit opt-outs native', () => {
		let {child} = pair()
		let add = vi.spyOn(child, 'addEventListener')
		let controller = new AbortController()
		let options: DOMEventOptions[] = [
			{capture: true}, {passive: true}, {delegate: false}, {signal: controller.signal},
		]
		let calls = options.map(option => {
			let handler = vi.fn()
			DOMEvents.on(child, 'mousedown', handler, null, option)
			return handler
		})

		expect(add).toHaveBeenCalledTimes(4)
		controller.abort()
		child.dispatchEvent(new Event('mousedown'))
		expect(calls.map(fn => fn.mock.calls.length)).toEqual([1, 1, 1, 0])
		for (let i = 0; i < calls.length; i++) {
			DOMEvents.off(child, 'mousedown', calls[i], null, !!options[i].capture)
		}
	})

	it('keeps detached, shadow, high-frequency, custom and non-element targets native', () => {
		let {child, parent} = pair()
		let shadow = parent.attachShadow({mode: 'open'})
		let inner = document.createElement('button')
		shadow.append(inner)
		let detached = document.createElement('button')
		for (let el of [inner, detached, window, document]) {
			let handler = vi.fn()
			DOMEvents.on(el, 'keydown', handler)
			el.dispatchEvent(new Event('keydown'))
			DOMEvents.off(el, 'keydown', handler)
			expect(handler).toHaveBeenCalledOnce()
		}
		for (let type of ['pointermove', 'wheel', 'focus', 'transition-enter-ended'] as const) {
			let handler = vi.fn()
			DOMEvents.on(child, type, handler)
			child.dispatchEvent(new Event(type))
			DOMEvents.off(child, type, handler)
			expect(handler).toHaveBeenCalledOnce()
		}
	})

	it('preserves target, receivers and currentTarget and restores the native event', () => {
		let {child, parent} = pair()
		let scope = {}
		let seen: unknown[] = []
		let event = new Event('click', {bubbles: true})
		let handler = function(this: unknown, e: Event) {
			seen.push(this, e.currentTarget, e.target)
		}
		DOMEvents.on(child, 'click', handler, scope)
		DOMEvents.on(parent, 'click', handler)
		document.addEventListener('click', handler, {once: true})
		child.dispatchEvent(event)
		expect(seen).toEqual([scope, child, child, parent, parent, child, document, document, child])
		expect(Object.hasOwn(event, 'currentTarget')).toBe(false)
		expect(Object.hasOwn(event, 'stopImmediatePropagation')).toBe(false)
		DOMEvents.off(child, 'click', handler)
		DOMEvents.off(parent, 'click', handler)
	})

	it('keeps same-element listeners for stopPropagation and skips them for immediate stop', () => {
		let {child, parent} = pair()
		let next = vi.fn()
		let outer = vi.fn()
		DOMEvents.on(parent, 'mouseup', outer)
		for (let immediate of [false, true]) {
			DOMEvents.once(child, 'mouseup', e => {
				if (immediate) {
					e.stopImmediatePropagation()
				}
				else {
					e.stopPropagation()
				}
			})
			DOMEvents.on(child, 'mouseup', next)
			child.dispatchEvent(new Event('mouseup', {bubbles: true}))
			DOMEvents.off(child, 'mouseup', next)
		}
		expect(next).toHaveBeenCalledOnce()
		expect(outer).not.toHaveBeenCalled()
		DOMEvents.off(parent, 'mouseup', outer)
	})

	it('removes once before recursion, reports exceptions and continues dispatch', () => {
		let {child} = pair()
		let error = new Error('handler')
		let report = vi.fn()
		vi.stubGlobal('reportError', report)
		let first = vi.fn(() => {
			child.dispatchEvent(new Event('click', {bubbles: true}))
			throw error
		})
		let next = vi.fn()
		try {
			DOMEvents.once(child, 'click', first)
			DOMEvents.on(child, 'click', next)
			child.click()
			expect(first).toHaveBeenCalledOnce()
			expect(report).toHaveBeenCalledWith(error)
			expect(next).toHaveBeenCalledTimes(2)
		}
		finally {
			DOMEvents.off(child, 'click', next)
			vi.unstubAllGlobals()
		}
	})

	it('honors removals, defers same-target additions and keeps the original ancestry', () => {
		let {child, parent} = pair()
		let old = vi.fn()
		let added = vi.fn()
		let outer = vi.fn()
		DOMEvents.once(child, 'click', () => {
			DOMEvents.off(child, 'click', old)
			DOMEvents.on(child, 'click', added)
			document.body.append(child)
		})
		DOMEvents.on(child, 'click', old)
		DOMEvents.once(parent, 'click', outer)
		child.click()
		expect(old).not.toHaveBeenCalled()
		expect(added).not.toHaveBeenCalled()
		expect(outer).toHaveBeenCalledOnce()
		child.click()
		expect(added).toHaveBeenCalledOnce()
		DOMEvents.off(child, 'click', added)
	})

	it('matches original scoped and wrapped handlers regardless of backend', () => {
		let {child} = pair()
		let first = {}
		let second = {}
		let handler = vi.fn()
		let wrapped = vi.fn()
		DOMEvents.on(child, 'click', handler, first)
		DOMEvents.on(child, 'click', handler, second)
		DOMEvents.bindEvent(child, 'click', handler, first, wrapped, {})
		DOMEvents.on(child, 'click', handler, second, {delegate: false})
		child.click()
		expect(handler.mock.contexts).toEqual([second, first, second])
		expect(wrapped).toHaveBeenCalledOnce()
		DOMEvents.off(child, 'click', handler, first)
		child.click()
		expect(handler).toHaveBeenCalledTimes(5)
		expect(wrapped).toHaveBeenCalledOnce()
		DOMEvents.off(child, 'click', handler)
		child.click()
		expect(handler).toHaveBeenCalledTimes(5)
	})

	it('removes only the matched modifier wrapper for the same method and scope', () => {
		for (let delegate of [true, false]) {
			let {child} = pair()
			let fn = vi.fn()
			let scope = {}
			let options = Object.freeze({delegate})
			DOMModifiableEvents.on(child, 'click', ['once'], fn, scope, options)
			DOMEvents.on(child, 'click', fn, scope, options)
			child.click()
			child.click()
			expect(fn).toHaveBeenCalledTimes(3)
			DOMEvents.off(child, 'click', fn, scope)
		}
	})

	it('requires bubbling unless opted out and removes filtered once only on a match', () => {
		let {parent, child} = pair()
		let handler = vi.fn()
		let native = vi.fn()
		DOMModifiableEvents.on(parent, 'click', ['self', 'once', 'prevent'], handler)
		DOMModifiableEvents.on(parent, 'click', ['prevent'], native, null, {delegate: false})
		parent.dispatchEvent(new Event('click'))
		expect(handler).not.toHaveBeenCalled()
		expect(native).toHaveBeenCalledOnce()
		DOMEvents.off(parent, 'click', native)
		child.click()
		let event = new Event('click', {bubbles: true, cancelable: true})
		parent.dispatchEvent(event)
		parent.click()
		expect(event.defaultPrevented).toBe(true)
		expect(handler).toHaveBeenCalledOnce()
	})
})
