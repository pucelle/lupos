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

	test('a failed or invalid capture retains previous inputs and restores the enclosing tracker', () => {
		let outer = {iid: 1, willUpdate: vi.fn(), update: vi.fn()}
		let inner = {iid: 2, willUpdate: vi.fn(), update: vi.fn()}
		let data = {a: 1, b: 2, c: 3}

		runTracked(inner, () => trackGet(data, 'a'))
		runTracked(outer, () => {
			expect(() => runTracked(inner, () => {
				trackGet(data, 'b')
				throw new Error('failed')
			})).toThrow('failed')

			runTracked(inner, () => trackGet(data, 'b'), () => false)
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
