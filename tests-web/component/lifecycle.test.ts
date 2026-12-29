import {EventFirer, UpdateQueue, watchComponentUpdate} from '../../web/src'
import {describe, it, expect, vi} from 'vitest'


/** Represents a component that reports completed updates through the shared event emitter. */
class TestComponent extends EventFirer {

	/** The identifier of the test's only update target. */
	readonly iid = 1

	/** Schedules the next component update. */
	willUpdate() {
		UpdateQueue.enqueue(this)
	}

	/** Signals that the component's content is ready. */
	update() {
		this.fire('updated')
	}
}


describe('watchComponentUpdate', () => {

	it('ignores an update already interrupted by a nested disconnect', () => {
		let component = new TestComponent()
		let updated = vi.fn()
		let disconnected = vi.fn()
		component.once('updated', () => component.fire('will-disconnect'))
		watchComponentUpdate(component, updated, disconnected)

		component.fire('updated')
		expect(disconnected).toHaveBeenCalledOnce()
		expect(updated).not.toHaveBeenCalled()
		expect(component.hasListeners()).toBe(false)
	})

	it('waits for same-turn work and releases idle registrations', async () => {
		let component = new TestComponent()
		let callback = vi.fn()
		watchComponentUpdate(component, callback)
		await Promise.resolve()
		expect(callback).toHaveBeenCalledOnce()
		expect(component.hasListeners()).toBe(false)

		watchComponentUpdate(component, callback)
		component.willUpdate()
		await Promise.resolve()
		expect(callback).toHaveBeenCalledOnce()
		await UpdateQueue.untilComplete()
		expect(callback).toHaveBeenCalledTimes(2)
		expect(component.hasListeners()).toBe(false)
	})

	it('cancels a queued wait without affecting the next connection', async () => {
		let component = new TestComponent()
		let updated = vi.fn()
		let disconnected = vi.fn()
		let next = vi.fn()

		component.willUpdate()
		watchComponentUpdate(component, updated, disconnected)
		component.fire('will-disconnect')
		expect(disconnected).toHaveBeenCalledOnce()
		expect(component.hasListeners()).toBe(false)

		watchComponentUpdate(component, next)
		await UpdateQueue.untilComplete()
		expect(updated).not.toHaveBeenCalled()
		expect(next).toHaveBeenCalledOnce()
		expect(component.hasListeners()).toBe(false)
	})
})
