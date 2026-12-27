import {EventFirer} from '../../web/src'
import { describe, it, expect, vi} from 'vitest'


describe('Test EventFirer', () => {
	let e = new EventFirer()
	let fn = vi.fn()
	let scope = {}

	it('EventFirer', () => {
		e.on('name', fn, scope)
		expect(e.hasListenerType('name')).toEqual(true)
		expect(e.hasListener('name', fn)).toEqual(true)
		expect(e.hasListener('name', fn, scope)).toEqual(true)

		expect(e.hasListenerType('other_name')).toEqual(false)
		expect(e.hasListener('name', function(){})).toEqual(false)
		expect(e.hasListener('name', fn, {})).toEqual(false)

		e.fire('name')
		expect(fn).toHaveBeenCalledTimes(1)
		e.off('name', fn)

		expect(e.hasListenerType('name')).toEqual(false)
		expect(e.hasListener('name', fn)).toEqual(false)
		expect(e.hasListener('name', fn, scope)).toEqual(false)

		e.on('name', fn, scope)
		e.off('name', fn, scope)

		expect(e.hasListenerType('name')).toEqual(false)
		expect(e.hasListener('name', fn)).toEqual(false)
		expect(e.hasListener('name', fn, scope)).toEqual(false)

		e.once('name_2', fn, scope)
		e.fire('name_2')
		expect(fn).toHaveBeenCalledTimes(2)

		expect(e.hasListenerType('name_2')).toEqual(false)
		expect(e.hasListener('name_2', fn)).toEqual(false)
		expect(e.hasListener('name_2', fn, scope)).toEqual(false)

		e.once('name_2', fn, scope)
		e.removeAllListeners()
		expect(e.hasListenerType('name_2')).toEqual(false)
	})
})

describe('EventFirer.onMany', () => {
	it('disposes only its own registrations even for identical callbacks', () => {
		let events = new EventFirer<{start(value: number): void, end(): void}>()
		let scope = {}
		let start = vi.fn()
		let end = vi.fn()
		events.on('start', start, scope)
		let dispose = events.onMany({start, end}, scope)
		events.fire('start', 1)
		expect(start.mock.contexts).toEqual([scope, scope])

		dispose()
		dispose()
		events.fire('start', 2)
		events.fire('end')
		expect(start.mock.calls).toEqual([[1], [1], [2]])
		expect(end).not.toHaveBeenCalled()
	})
})


describe('EventFirer dispatch', () => {
	it('keeps the current snapshot when a handler replaces the listeners', () => {
		let emitter = new EventFirer()
		let calls: string[] = []
		emitter.on('event', () => {
			calls.push('first')
			emitter.removeAllListeners()
			emitter.on('event', () => calls.push('replacement'))
		})
		emitter.on('event', () => calls.push('second'))
		emitter.fire('event')
		emitter.fire('event')
		expect(calls).toEqual(['first', 'second', 'replacement'])
	})

	it('defers appended listeners until the next dispatch', () => {
		let emitter = new EventFirer()
		let calls: string[] = []
		emitter.on('event', () => {
			calls.push('first')
			emitter.on('event', () => calls.push('added'))
		})
		emitter.on('event', () => calls.push('second'))

		emitter.fire('event')
		emitter.fire('event')
		expect(calls).toEqual(['first', 'second', 'first', 'second', 'added'])
	})

	it('applies removals to nested dispatch while preserving the outer list', () => {
		let emitter = new EventFirer<{event(source: string): void}>()
		let calls: string[] = []
		let second = (source: string) => calls.push(source + ' second')
		emitter.on('event', source => {
			calls.push(source + ' first')
			if (source === 'outer') {
				emitter.off('event', second)
				emitter.fire('event', 'nested')
			}
		})
		emitter.on('event', second)

		emitter.fire('event', 'outer')
		expect(calls).toEqual(['outer first', 'nested first', 'outer second'])
	})

	it('removes a lone once handler before nested dispatch', () => {
		let emitter = new EventFirer()
		let once = vi.fn(() => emitter.fire('event'))
		emitter.once('event', once)
		emitter.fire('event')
		expect(once).toHaveBeenCalledOnce()
		expect(emitter.hasListeners()).toBe(false)
	})

	it('skips a once registration already consumed by an earlier nested dispatch', () => {
		let emitter = new EventFirer()
		let handler = vi.fn()
		emitter.once('event', () => emitter.fire('event'))
		emitter.once('event', handler)
		emitter.once('event', handler)

		emitter.fire('event')
		expect(handler).toHaveBeenCalledTimes(2)
		expect(emitter.hasListeners()).toBe(false)
	})

	it('keeps scoped duplicates independent during promotion and removal', () => {
		let emitter = new EventFirer()
		let fn = vi.fn()
		let a = {}
		let b = {}
		emitter.on('event', fn, a)
		emitter.on('event', fn, b)
		emitter.on('event', fn, a)
		emitter.off('event', fn, a)
		emitter.fire('event')
		expect(fn.mock.contexts).toEqual([b])
		emitter.off('event', fn)
		expect(emitter.hasListeners()).toBe(false)
	})
})


/** Expose connection cleanup on a test emitter. */
class Host extends EventFirer {
	disconnect() {
		this.removeTemporaryListeners()
	}
}


it('cleans up connection listeners independently from retained registrations', () => {
	let host = new Host()
	let fn = vi.fn()
	let context = {}
	host.on('click', fn)
	host.$onTemplate('click', fn, context)
	host.once('click', fn)
	host.on('other', fn)
	host.disconnect()
	host.disconnect()
	expect(host.hasListenerType('other')).toBe(false)
	host.fire('click')
	expect(fn.mock.contexts).toEqual([context])

	host.removeAllListeners()
	expect(host.hasListeners()).toBe(false)
	host.fire('click')
	expect(fn).toHaveBeenCalledOnce()
})


it('keeps retained callbacks in registration order when temporary handlers are removed', () => {
	let host = new Host()
	let calls: number[] = []
	host.$onTemplate('click', () => calls.push(1), null)
	host.on('click', () => calls.push(2))
	host.$onTemplate('click', () => calls.push(3), null)
	host.fire('click')
	host.disconnect()
	host.fire('click')
	expect(calls).toEqual([1, 2, 3, 1, 3])
})
