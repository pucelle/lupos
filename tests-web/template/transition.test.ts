import {describe, expect, test, vi} from 'vitest'
import {
	DIRECT_PART_CHANGE, disconnectParts, PartCallbackParameterMask, PartDelegator, PartPositionType,
	TransitionBindingBase,
} from '../../web/src'


/** Drive the host-independent lifecycle without a renderer or timing assumptions. */
class Effect extends TransitionBindingBase<number> {

	/** Each leave completes independently, allowing stale callbacks to run out of order. */
	transition = {
		cancel: vi.fn(),
		enter: vi.fn(async () => true),
		leave: vi.fn(() => Promise.resolve(true)),
	}
}


describe('Conditional parts', () => {
	test('calls an available update with no arguments and accepts static parts', () => {
		let update = vi.fn()
		let part = new PartDelegator(() => ({update}))
		part.update(true)
		part.update(true)
		part.update(false)
		expect(update.mock.calls).toEqual([[], []])

		let afterConnectCallback = vi.fn()
		let fixed = new PartDelegator(() => ({afterConnectCallback}))
		fixed.afterConnectCallback(0)
		fixed.update(true)
		fixed.update(true)
		expect(afterConnectCallback).toHaveBeenCalledExactlyOnceWith(DIRECT_PART_CHANGE)
	})

	test('clears cached references and discards only disposable bindings', () => {
		let dispose = vi.fn()
		let disconnect = vi.fn()
		let publish = vi.fn()
		let make = vi.fn(() => ({dispose, beforeDisconnectCallback: disconnect, afterConnectCallback: vi.fn()}))
		let part = new PartDelegator(make, publish)
		part.update(true)
		expect(publish).toHaveBeenLastCalledWith(make.mock.results[0].value)
		part.update(false)
		part.update(false)
		expect(publish).toHaveBeenLastCalledWith(null)
		expect(dispose).toHaveBeenCalledOnce()

		part.afterConnectCallback(0)
		part.update(true)
		part.update(false)
		expect(make).toHaveBeenCalledTimes(2)
		expect(dispose).toHaveBeenCalledTimes(2)
		expect(disconnect).not.toHaveBeenCalled()
	})

	test('a binding can disconnect its host during connection and reconnect once', () => {
		let connect = vi.fn()
		let disconnect = vi.fn()
		let part = new PartDelegator(() => ({
			afterConnectCallback: connect,
			beforeDisconnectCallback: disconnect,
		}))
		connect.mockImplementationOnce(() => part.beforeDisconnectCallback(0))

		part.update(true)
		part.afterConnectCallback(0)
		expect(disconnect).toHaveBeenCalledOnce()

		part.afterConnectCallback(0)
		part.afterConnectCallback(0)
		expect(connect).toHaveBeenCalledTimes(2)
	})

	test('a failed connection can be retried with the same binding', () => {
		let connect = vi.fn().mockImplementationOnce(() => {
			throw new Error('connection failed')
		})
		let make = vi.fn(() => ({afterConnectCallback: connect}))
		let part = new PartDelegator(make)

		part.update(true)
		expect(() => part.afterConnectCallback(0)).toThrow('connection failed')
		part.afterConnectCallback(0)
		expect(make).toHaveBeenCalledOnce()
		expect(connect).toHaveBeenCalledTimes(2)
	})

	test('reuses a transition binding after a guard change', () => {
		let make = vi.fn(() => new Effect())
		let part = new PartDelegator(make)
		part.afterConnectCallback(0)
		part.update(true, 1)
		part.update(false)
		part.update(true, 2)
		expect(make).toHaveBeenCalledOnce()
		expect(make.mock.results[0].value.transition.leave).toHaveBeenCalledOnce()
	})
})


describe('Shared transition parts', () => {
	test('a superseded disconnect cannot complete the next leave', async () => {
		let effect = new Effect()
		let part = new PartDelegator(() => effect)
		let first = Promise.withResolvers<boolean>()
		let second = Promise.withResolvers<boolean>()
		effect.transition.leave.mockReturnValueOnce(first.promise).mockReturnValueOnce(second.promise)
		part.update(true, 1)
		part.afterConnectCallback(DIRECT_PART_CHANGE)
		let old = part.beforeDisconnectCallback(DIRECT_PART_CHANGE)
		part.afterConnectCallback(DIRECT_PART_CHANGE)
		let current = part.beforeDisconnectCallback(DIRECT_PART_CHANGE)
		first.resolve(false)
		await old
		let repeated = part.beforeDisconnectCallback(DIRECT_PART_CHANGE)
		expect(repeated).toBeInstanceOf(Promise)
		expect(effect.transition.leave).toHaveBeenCalledTimes(2)
		second.resolve(true)
		await current
		await repeated
		expect(part.beforeDisconnectCallback(DIRECT_PART_CHANGE)).toBeUndefined()
	})

	test('parallel disconnects preserve local, global and immediate masks', async () => {
		let parent = new Effect()
		let child = new Effect()
		let global = new Effect(['global'])
		for (let part of [parent, child, global]) {
			part.update(1)
			part.afterConnectCallback(0)
		}
		let wait = disconnectParts([
			[parent, PartPositionType.DirectChildNode],
			[child, PartPositionType.Normal],
			[global, PartPositionType.Normal],
		], DIRECT_PART_CHANGE)
		expect(parent.transition.leave).toHaveBeenCalledOnce()
		expect(global.transition.leave).toHaveBeenCalledOnce()
		expect(child.transition.leave).not.toHaveBeenCalled()
		await wait
		global.afterConnectCallback(0)
		expect(global.beforeDisconnectCallback(PartCallbackParameterMask.MoveImmediately)).toBeUndefined()
		expect(global.transition.leave).toHaveBeenCalledOnce()
	})
})
