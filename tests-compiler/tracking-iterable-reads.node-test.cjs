const assert = require('node:assert/strict')
const test = require('node:test')
const {compileTracking} = require('./compiler-test-helpers.cjs')


/** Execute generated tracking against the same sets as the loop and binding targets. */
test('collection receivers and destructured tracking annotations', async t => {
	let {IterableReads} = await compileTracking(t, 'iterable-reads')
	let {runTracked, trackGet} = await import('lupos')

	/** Count subscriptions synchronously, before any asynchronous continuation. */
	function observe(read) {
		let count = 0
		runTracked({willUpdate() { count++ }}, read)
		return () => count
	}

	for (let method of ['count', 'values', 'copy', 'first']) {
		await t.test(method, async () => {
			let target = new IterableReads()
			let {selected} = target.data
			if (method !== 'count') {
				selected.add(2)
			}
			let result
			let updates = observe(() => {
				if (method === 'values') {
					result = [...target.values()]
				}
				else if (method === 'first') {
					result = target.first(() => target.state.selected)
				}
				else {
					result = target[method]()
				}
			})

			assert.deepEqual(await result, method === 'first' ? 2 : method === 'count' ? 0 : [2])
			assert.equal(target.calls.length, 1)
			target.change()
			assert.equal(updates(), 1)
			assert.ok(selected.has(1))
		})
	}

	await t.test('conditional iteration preserves evaluation order', () => {
		let target = new IterableReads()
		let updates = observe(() => [...target.conditional(false)])
		assert.equal(target.calls.length, 0)
		assert.deepEqual([...target.conditional(true)], [])
		assert.equal(target.calls.length, 1)
		target.change()
		assert.equal(updates(), 1)
	})

	await t.test('only explicitly observed members notify and subscribe', () => {
		let target = new IterableReads()
		let {pending, selected} = target.data
		let hidden = observe(() => trackGet(pending, ''))
		let visible = observe(() => trackGet(selected, ''))
		let reads = observe(() => target.read(target.data))
		target.change()
		target.clear()
		assert.equal(hidden(), 0)
		assert.equal(visible(), 2)
		assert.equal(reads(), 2)
	})
})
