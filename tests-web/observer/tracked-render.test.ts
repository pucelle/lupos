import {describe, expect, test, vi} from 'vitest'
import {beginTrack, endTrack, runTracked, trackGet, trackSet, untrack} from '../../web/src'


describe('Template render dependencies', () => {
	test('a successful empty pass removes both sides of an old dependency', () => {
		let target = {iid: 1, willUpdate: vi.fn(), update: vi.fn()}
		let data = {value: 1}

		beginTrack(target)
		trackGet(data, 'value')
		endTrack()

		beginTrack(target)
		endTrack()
		trackSet(data, 'value')
		expect(target.willUpdate).not.toHaveBeenCalled()

		untrack(target)
		trackSet(data, 'value')
		expect(target.willUpdate).not.toHaveBeenCalled()
	})

	test('a successful capture returns its result and replaces previous inputs', () => {
		let target = {iid: 1, willUpdate: vi.fn(), update: vi.fn()}
		let data = {a: 1, b: 2}

		runTracked(target, () => trackGet(data, 'a'))
		let result = runTracked(target, () => {
			trackGet(data, 'b')
			return data.b
		})

		expect(result).toBe(2)
		trackSet(data, 'a')
		expect(target.willUpdate).not.toHaveBeenCalled()
		trackSet(data, 'b')
		expect(target.willUpdate).toHaveBeenCalledOnce()
		untrack(target)
	})

	test('a failed capture retains previous inputs and restores the enclosing tracker', () => {
		let outer = {iid: 1, willUpdate: vi.fn(), update: vi.fn()}
		let inner = {iid: 2, willUpdate: vi.fn(), update: vi.fn()}
		let data = {a: 1, b: 2, c: 3}

		runTracked(inner, () => trackGet(data, 'a'))
		runTracked(outer, () => {
			expect(() => runTracked(inner, () => {
				trackGet(data, 'b')
				throw new Error('failed')
			})).toThrow('failed')

			trackGet(data, 'c')
		})

		trackSet(data, 'b')
		expect(inner.willUpdate).not.toHaveBeenCalled()
		trackSet(data, 'a')
		expect(inner.willUpdate).toHaveBeenCalledTimes(1)
		trackSet(data, 'c')
		expect(outer.willUpdate).toHaveBeenCalledTimes(1)
	})
})
