import {describe, expect, test, vi} from 'vitest'
import {
	AwaitBlock, UpdateQueue, CacheableKeyedBlock, CompiledTemplateResult, ForBlock, PerFrameTransition,
	DIRECT_PART_CHANGE, PartCallbackParameterMask, PartPositionType, ProjectionPart, SlotContentType, Template, updateTemplateResultList,
} from '../../web/src'


/** Detached instance used to observe host-independent lifetime decisions. */
class Instance extends Template<string> {
	update = vi.fn()
	dispose = vi.fn()
}


/** Represents projected content that records the lifecycle flags it receives. */
class Projection extends ProjectionPart<object> {
	connect = vi.fn()
	disconnect = vi.fn()
}


describe('Shared template runtime', () => {
	test('projection preserves source flags and ignores stale releases across outlet switches', () => {
		let source = new Projection()
		let first = {}
		let second = {}
		let leave = Promise.resolve()
		source.disconnect.mockReturnValue(leave)

		source.afterConnectCallback(0)
		expect(source.connect).not.toHaveBeenCalled()
		source.place(first)
		source.place(second)
		source.release(DIRECT_PART_CHANGE, first)
		expect(source.connect.mock.calls).toEqual([[0]])
		expect(source.disconnect).not.toHaveBeenCalled()

		expect(source.beforeDisconnectCallback(DIRECT_PART_CHANGE)).toBe(leave)
		source.afterConnectCallback(0)
		expect(source.release(0, second)).toBe(leave)
		source.place(first, DIRECT_PART_CHANGE)
		expect(source.connect.mock.calls).toEqual([[0], [0], [DIRECT_PART_CHANGE]])
		expect(source.disconnect.mock.calls).toEqual([[DIRECT_PART_CHANGE], [0]])
	})

	test('a projection placed first connects with the caller and can be released while detached', () => {
		let source = new Projection()
		let outlet = {}
		source.place(outlet, DIRECT_PART_CHANGE)
		expect(source.connect).not.toHaveBeenCalled()
		source.afterConnectCallback(0)
		source.beforeDisconnectCallback(0)
		source.release(0, outlet)
		source.afterConnectCallback(DIRECT_PART_CHANGE)
		expect(source.connect.mock.calls).toEqual([[0]])
		expect(source.disconnect.mock.calls).toEqual([[0]])
	})

	test('live disconnects finish each callback before advancing and wait for all leaves', async () => {
		let left = Promise.withResolvers<void>()
		let right = Promise.withResolvers<void>()
		let first = {afterConnectCallback: vi.fn(), beforeDisconnectCallback: vi.fn(() => left.promise)}
		let second = {afterConnectCallback: vi.fn(), beforeDisconnectCallback: vi.fn(() => right.promise)}
		let cleanup = {dispose: vi.fn()}

		/**
		 * Yields parts one at a time to verify
		 * that each disconnect starts before traversal continues.
		 */
		function* parts() {
			yield [first, PartPositionType.DirectChildNode] as const
			expect(first.beforeDisconnectCallback).toHaveBeenCalledWith(DIRECT_PART_CHANGE)
			yield [cleanup, null] as const
			yield [second, PartPositionType.Normal] as const
		}

		let complete = vi.fn()
		let pending = Template.disconnectParts(parts(), DIRECT_PART_CHANGE)!.then(complete)
		expect(second.beforeDisconnectCallback).toHaveBeenCalledWith(PartCallbackParameterMask.FromOwnStateChange)
		expect(cleanup.dispose).not.toHaveBeenCalled()
		left.resolve()
		await Promise.resolve()
		expect(complete).not.toHaveBeenCalled()
		right.resolve()
		await pending
		expect(complete).toHaveBeenCalledOnce()
	})

	test('a stale leave cannot disconnect a restored template or visit cleanup-only entries', async () => {
		let leave = Promise.withResolvers<void>()
		let root = {afterConnectCallback: vi.fn(), beforeDisconnectCallback: vi.fn().mockReturnValueOnce(leave.promise)}
		let nested = {afterConnectCallback: vi.fn(), beforeDisconnectCallback: vi.fn()}
		let cleanup = {dispose: vi.fn()}
		let instance = new Instance('test', null, [
			root, PartPositionType.DirectChildNode,
			cleanup, null,
			nested, PartPositionType.Normal,
		])

		instance.afterConnectCallback(DIRECT_PART_CHANGE)
		instance.afterConnectCallback(DIRECT_PART_CHANGE)
		expect(root.afterConnectCallback).toHaveBeenCalledExactlyOnceWith(DIRECT_PART_CHANGE)
		expect(nested.afterConnectCallback).toHaveBeenCalledExactlyOnceWith(PartCallbackParameterMask.FromOwnStateChange)

		let pending = instance.leave()
		expect(root.beforeDisconnectCallback).toHaveBeenCalledExactlyOnceWith(DIRECT_PART_CHANGE)
		instance.afterConnectCallback(DIRECT_PART_CHANGE)
		leave.resolve()
		await pending
		expect(instance.beforeDisconnectCallback(DIRECT_PART_CHANGE)).toBeUndefined()
		expect(root.beforeDisconnectCallback).toHaveBeenCalledTimes(2)
		expect(cleanup.dispose).not.toHaveBeenCalled()
	})

	test('a physical disconnect during a leave stops the previous traversal', () => {
		let first = {afterConnectCallback: vi.fn(), beforeDisconnectCallback: vi.fn()}
		let second = {afterConnectCallback: vi.fn(), beforeDisconnectCallback: vi.fn()}
		let instance = new Instance('test', null, [
			first, PartPositionType.DirectChildNode,
			second, PartPositionType.DirectChildNode,
		])

		instance.afterConnectCallback(0)
		first.beforeDisconnectCallback.mockImplementationOnce(() => {
			instance.beforeDisconnectCallback(PartCallbackParameterMask.MoveImmediately)
		})

		expect(instance.beforeDisconnectCallback(DIRECT_PART_CHANGE)).toBeUndefined()
		expect(second.beforeDisconnectCallback.mock.calls).toEqual([[PartCallbackParameterMask.MoveImmediately]])
	})

	test('stops a flat connection when a receiver disconnects its template', () => {
		let first = {afterConnectCallback: vi.fn(), beforeDisconnectCallback: vi.fn()}
		let next = {afterConnectCallback: vi.fn(), beforeDisconnectCallback: vi.fn()}
		let instance = new Instance('test', null, [
			first, PartPositionType.DirectChildNode,
			next, PartPositionType.Normal,
		])

		first.afterConnectCallback.mockImplementationOnce(() => instance.beforeDisconnectCallback(0))
		instance.afterConnectCallback(0)
		expect(next.afterConnectCallback).not.toHaveBeenCalled()
		instance.afterConnectCallback(0)
		expect(next.afterConnectCallback).toHaveBeenCalledOnce()
	})

	test('a failed connection can retry the same retained template', () => {
		let part = {
			afterConnectCallback: vi.fn().mockImplementationOnce(() => { throw new Error('failed connection') }),
			beforeDisconnectCallback: vi.fn(),
		}
		let instance = new Instance('test', null, [part, PartPositionType.Normal])

		expect(() => instance.afterConnectCallback(0)).toThrow('failed connection')
		instance.afterConnectCallback(0)
		expect(part.afterConnectCallback).toHaveBeenCalledTimes(2)
	})

	test('keeps emitted HTML slot numbers stable', () => {
		expect([
			SlotContentType.TemplateResult, SlotContentType.TemplateResultList, SlotContentType.Text,
			SlotContentType.Node, SlotContentType.Promise, SlotContentType.NodeList,
		]).toEqual([0, 1, 2, 3, 4, 5])
	})

	test('a failed switch preserves the old keyed instance and releases only the new one', () => {
		let create = vi.fn((maker: string, context: unknown) => new Instance(maker, context))
		let place = vi.fn()
		let block = new CacheableKeyedBlock<CompiledTemplateResult<string>, Instance>({
			makeTemplate: create,
			updateExternalTemplate: place,
		})
		let a = new CompiledTemplateResult('same', [1], {})
		let b = new CompiledTemplateResult('same', [2], {})

		block.update(1, a)
		let first = create.mock.results[0].value
		block.update(1, null)
		place.mockImplementationOnce(() => { throw new Error('setter') })
		expect(() => block.update(1, b)).toThrow('setter')
		expect(create.mock.results[1].value.dispose).toHaveBeenCalledOnce()

		block.update(1, a)
		expect(place).toHaveBeenLastCalledWith(first, a.values)
		expect(first.dispose).not.toHaveBeenCalled()
		block.update(1, b)
		expect(first.dispose).toHaveBeenCalledOnce()
		block.dispose()
		expect(create.mock.results[2].value.dispose).toHaveBeenCalledOnce()
	})

	test('positional updates retain the array and clean up failed replacements', () => {
		let previous = [new Instance('a', null), new Instance('b', null)]
		let results = ['a', 'b'].map(maker => new CompiledTemplateResult(maker, [1], null))
		let replace = vi.fn((result: CompiledTemplateResult<string>) => new Instance(result.maker, result.context))
		let ops = {replace, remove: (instance: Instance) => instance.dispose()}

		expect(updateTemplateResultList(previous, results, ops)).toBe(previous)
		expect(replace).not.toHaveBeenCalled()
		results.reverse()
		replace.mockImplementationOnce(() => new Instance('b', null))
			.mockImplementationOnce(() => { throw new Error('failed') })
		expect(() => updateTemplateResultList(previous, results, ops)).toThrow('failed')
		expect(replace.mock.results[0].value.dispose).toHaveBeenCalledOnce()
		expect(previous.every(item => !item.dispose.mock.calls.length)).toBe(true)
	})

	test('loops preserve host data timing and skip edits on renderer-only changes', () => {
		let owner = {iid: 1, willUpdate: vi.fn(), update: vi.fn()}
		let html = new ForBlock<number, number>(owner, null, 'template')
		let paint = new ForBlock<number, number>(owner, null, 'occurrence')
		let items = [2]
		for (let loop of [html, paint]) {
			loop.updateRenderFn(item => item)
			loop.updateData(items)
		}

		items.push(2)
		expect(html.renderItems().results).toEqual([2])
		paint.commit(paint.renderItems().keys)
		paint.updateRenderFn((item, index) => item + index)
		let rendered = paint.renderItems()
		expect(rendered.results).toEqual([2, 3])
		expect(paint.getEdits(rendered.keys)).toBeNull()
		paint.updateKey(item => item)
		expect(() => paint.renderItems()).toThrow('Duplicate key')
	})

	test('retains duplicate rows in order and ignores completion of a reversed leave', async () => {
		let owner = {iid: 1, willUpdate: vi.fn(), update: vi.fn()}
		let loop = new ForBlock<number, number, string>(owner, null, 'occurrence')
		let dispose = vi.fn()
		let first = Promise.withResolvers<void>()
		let second = Promise.withResolvers<void>()
		let again = Promise.withResolvers<void[]>()

		loop.commit([2, 2])
		loop.releaseRow(0, 'first', first.promise, dispose)
		loop.releaseRow(1, 'second', second.promise, dispose)
		loop.commit([])
		expect(loop.takeLeaving(2)).toBe('first')
		expect(loop.takeLeaving(2)).toBe('second')

		loop.commit([2])
		loop.releaseRow(0, 'first', again.promise, dispose)
		first.resolve()
		second.resolve()
		await Promise.resolve()
		expect(dispose).not.toHaveBeenCalled()

		again.resolve([])
		await Promise.resolve()
		expect(dispose).toHaveBeenCalledExactlyOnceWith('first')
		expect(loop.takeLeaving(2)).toBeUndefined()
	})

	test('releases synchronous rows immediately and skips incompatible leaving templates', async () => {
		let owner = {iid: 1, willUpdate: vi.fn(), update: vi.fn()}
		let loop = new ForBlock<number, number, string>(owner, null, 'template')
		let dispose = vi.fn()
		let wait = Promise.withResolvers<void>()

		loop.commit([1, 2])
		loop.releaseRow(0, 'sync', undefined, dispose)
		expect(dispose).toHaveBeenCalledExactlyOnceWith('sync')
		expect(loop.takeLeaving(1)).toBeUndefined()

		loop.releaseRow(1, 'old', wait.promise, dispose)
		loop.commit([2])
		loop.releaseRow(0, 'new', wait.promise, dispose)
		expect(loop.takeLeaving(2, row => row === 'new')).toBe('new')
		loop.dispose()
		expect(loop.takeLeaving(2)).toBeUndefined()

		wait.reject(new Error('interrupted'))
		await Promise.resolve()
		expect(dispose.mock.calls).toEqual([['sync'], ['old']])
	})

	test('replacing A with B and back to A settles once and ignores the stale rejection', async () => {
		let a = Promise.withResolvers<number>()
		let b = Promise.withResolvers<number>()
		let resolved = vi.fn()
		let rejected = vi.fn()
		let block = new AwaitBlock<number>(resolved, rejected)

		block.render(a.promise, true)
		let first = block.pending
		block.render(b.promise, true)
		block.render(a.promise, true)
		expect(block.pending).not.toBe(first)
		b.reject(new Error('obsolete'))
		a.resolve(3)
		await Promise.resolve()
		expect(resolved).not.toHaveBeenCalled()
		await UpdateQueue.untilComplete()
		expect(resolved).toHaveBeenCalledExactlyOnceWith(3)
		expect(rejected).not.toHaveBeenCalled()
		block.render(a.promise, true)
		await UpdateQueue.untilComplete()
		expect(resolved).toHaveBeenCalledTimes(1)
		expect(block.pending).toBeUndefined()
	})

	test('only the latest fallback paints and an immediate resolution skips it', async () => {
		let present = vi.fn()
		let block = new AwaitBlock<string>(present, vi.fn())
		let first = Promise.withResolvers<string>()
		let second = Promise.withResolvers<string>()
		block.render(first.promise, true, 'obsolete')
		block.render(second.promise, true, 'second')
		block.render(first.promise, true, 'latest')
		await UpdateQueue.untilComplete()
		expect(present.mock.calls).toEqual([['latest']])

		let done = Promise.resolve('done')
		block.render(done, true, 'skip')
		await done
		expect(present.mock.calls).toEqual([['latest']])
		await UpdateQueue.untilComplete()
		expect(present.mock.calls).toEqual([['latest'], ['done']])
	})

	test('withdrawing a fallback keeps the pending request without showing stale content', async () => {
		let present = vi.fn()
		let block = new AwaitBlock<string>(present, vi.fn())
		let source = Promise.withResolvers<string>()
		block.render(source.promise, true, 'obsolete')
		block.render(source.promise)
		await UpdateQueue.untilComplete()
		expect(present).not.toHaveBeenCalled()

		source.resolve('done')
		await source.promise
		await UpdateQueue.untilComplete()
		expect(present).toHaveBeenCalledExactlyOnceWith('done')
	})

	test('queued settlement respects replacement and reconnects only once', async () => {
		let present = vi.fn()
		let block = new AwaitBlock<string>(present, vi.fn())
		block.render(Promise.resolve('stale'), true)
		await Promise.resolve()
		block.render(Promise.resolve('current'), true)
		block.disconnect()
		await UpdateQueue.untilComplete()
		expect(present).not.toHaveBeenCalled()

		block.connect()
		await UpdateQueue.untilComplete()
		block.disconnect()
		block.connect()
		await UpdateQueue.untilComplete()
		expect(present).toHaveBeenCalledExactlyOnceWith('current')
	})

	test('pending requests track only active render scopes and release on disconnect', async () => {
		let block = new AwaitBlock<number>(vi.fn(), vi.fn())
		block.render(new Promise(() => {}), false)
		expect(UpdateQueue.beginAsyncUpdate()).toBeUndefined()
		block.connect()

		await UpdateQueue.runUntilSettled(async () => {
			let release = UpdateQueue.beginAsyncUpdate()
			expect(release).toBeTypeOf('function')
			release!()

			block.connect()
			block.disconnect()
		})
		expect(UpdateQueue.beginAsyncUpdate()).toBeUndefined()
		block.dispose()
	})

	test('disposal detaches the request even when the same promise is reused', async () => {
		let source = Promise.withResolvers<number>()
		let resolved = vi.fn()
		let block = new AwaitBlock<number>(resolved, vi.fn())
		block.render(source.promise, true)
		block.dispose()
		expect(block.pending).toBeUndefined()

		block.render(source.promise, true)
		expect(block.pending).toBeDefined()
		source.resolve(2)
		await UpdateQueue.untilComplete()
		expect(resolved).toHaveBeenCalledExactlyOnceWith(2)
	})

	test('manual frames honor delay, cancellation and completion', async () => {
		let transition = new PerFrameTransition<number>({duration: 100, delay: 10, easing: 'linear'}, true)
		let first = transition.playBetween(0, 20)
		transition.advance(9)
		expect(transition.playing).toBe(false)
		transition.advance(60)
		expect(transition.currentValue).toBe(10)
		transition.cancel()
		expect(await first).toBe(false)

		let second = transition.playTo(30)
		transition.advance(110)
		expect(await second).toBe(true)
		expect(transition.currentValue).toBe(30)
		expect(transition.running).toBe(false)
	})
})
