import {describe, expect, test, vi} from 'vitest'
import {
	AnimationFrame, DIRECT_PART_CHANGE, FrameLoop, PartCallbackParameterMask, PartDelegator,
	PartPositionType, PerFrameTransition, Template, TransitionBindingBase,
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


test('delta loops skip duplicate frames while elapsed loops report time since restart', () => {
	let current = vi.spyOn(AnimationFrame, 'requestCurrent').mockReturnValue(1)
	let next = vi.spyOn(AnimationFrame, 'requestNext').mockReturnValue(2)
	let cancel = vi.spyOn(AnimationFrame, 'cancel').mockImplementation(() => {})

	try {
		for (let delta of [true, false]) {
			let times: number[] = []
			let record = (ms: number) => times.push(ms)
			let loop = delta ? FrameLoop.fromDelta(record) : new FrameLoop(record)
			loop.start()
			current.mock.lastCall![0](100)
			next.mock.lastCall![0](112)
			next.mock.lastCall![0](112)
			next.mock.lastCall![0](130)
			loop.cancel()
			loop.start()
			current.mock.lastCall![0](500)
			next.mock.lastCall![0](505)
			loop.cancel()
			expect(times).toEqual(delta ? [12, 18, 5] : [0, 12, 12, 30, 0, 5])
		}
	}
	finally {
		current.mockRestore()
		next.mockRestore()
		cancel.mockRestore()
	}
})


test('automatic playback releases delayed starts on cancellation and finish', async () => {
	vi.useFakeTimers({toFake: ['setTimeout', 'clearTimeout']})
	let transition = new PerFrameTransition<number>({delay: 50})

	try {
		let first = transition.playBetween(0, 1)
		transition.cancel()
		expect(await first).toBe(false)
		expect(vi.getTimerCount()).toBe(0)

		transition.assignOptions({delay: 100})
		let second = transition.playBetween(0, 1)
		vi.advanceTimersByTime(99)
		expect(transition.playing).toBe(false)
		transition.finish()
		expect(await second).toBe(true)
		expect(vi.getTimerCount()).toBe(0)

		let third = transition.playBetween(0, 1)
		vi.advanceTimersByTime(100)
		expect(transition.playing).toBe(true)
		transition.cancel()
		expect(await third).toBe(false)
	}
	finally {
		transition.cancel()
		vi.useRealTimers()
	}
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
		let wait = Template.disconnectParts([
			parent, PartPositionType.DirectChildNode,
			child, PartPositionType.Normal,
			global, PartPositionType.Normal,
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

test('a finished listener can start another run without completing it', async () => {
	let transition = new PerFrameTransition<number>({duration: 100}, true)
	let next!: Promise<boolean>
	transition.once('finished', () => {
		next = transition.playTo(20)
	})

	let first = transition.playBetween(0, 10)
	transition.advance(100)
	expect(await first).toBe(true)
	expect(transition.running).toBe(true)
	transition.finish()
	expect(await next).toBe(true)
	expect(transition.currentValue).toBe(20)
})

test('start and final progress listeners can cancel the current run', async () => {
	let transition = new PerFrameTransition<number>({}, true)
	transition.once('started', () => transition.cancel())
	expect(await transition.playBetween(0, 1)).toBe(false)

	let finished = vi.fn()
	transition.on('finished', finished)
	let run = transition.playTo(2, () => transition.cancel())
	transition.finish()
	expect(await run).toBe(false)
	expect(finished).not.toHaveBeenCalled()
})

test('finishing from progress emits the final frame only once per run', async () => {
	let transition = new PerFrameTransition<number>({duration: 100}, true)
	let frames: number[] = []
	transition.on('progress', (_, progress) => {
		frames.push(progress)
		if (progress >= 0.8 && frames.length < 5) {
			transition.finish()
		}
	})

	let first = transition.playBetween(0, 1)
	transition.advance(90)
	expect(await first).toBe(true)
	let second = transition.playTo(2)
	transition.finish()
	expect(await second).toBe(true)
	expect(frames).toEqual([0.9, 1, 1])
})

test('a replacement started by the last progress event keeps its own completion', async () => {
	let transition = new PerFrameTransition<number>({}, true)
	let next!: Promise<boolean>
	transition.once('progress', () => {
		next = transition.playTo(20)
	})

	let first = transition.playBetween(0, 10)
	transition.finish()
	expect(await first).toBe(false)
	transition.finish()
	expect(await next).toBe(true)
	expect(transition.currentValue).toBe(20)
})
