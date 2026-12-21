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
