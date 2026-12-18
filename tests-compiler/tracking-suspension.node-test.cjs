const assert = require('node:assert/strict')
const test = require('node:test')
const {compileTracking} = require('./compiler-test-helpers.cjs')


/** Run fresh transformer output with the real Lupos dependency tracker. */
test('reactive writes survive loop suspension and synchronous writes still batch', async t => {
	let {SuspendedWrites} = await compileTracking(t, 'suspension')
	let {runTracked, trackGet, UpdateQueue} = await import('lupos')

	/** Record the value at each actual invalidation, including around the loop. */
	function observe(state, indexed = false) {
		let values = []
		let target = {willUpdate() {
			values.push(indexed ? state.items.slice() : state.value)
		}}
		runTracked(target, () => indexed ? trackGet(state.items, '') : trackGet(state, 'value'))
		return values
	}

	for (let [method, expected] of Object.entries({
		nestedForAwait: [1, 2],
		awaitSource: [2],
		singleStatement: [1, 2],
		repeated: [1, 2, 3, 4],
		forOf: [-1, 1, 2, 3],
		forAwait: [-1, 1, 2, 3],
		counted: [1, 2],
		whileLoop: [1, 2],
		doLoop: [1, 2],
		condition: [1, 2],
		increment: [1, 2],
		nested: [1, 2, 3, 4],
		indexed: [[1, 0], [1, 2]],
		sequential: [1, 2, 3],
		sync: [2],
	})) {
		await t.test(method, async () => {
			let state = new SuspendedWrites()
			let values = observe(state, method === 'indexed')
			await state[method]([1, 2])
			assert.deepEqual(values, expected)
		})
	}

	await t.test('queue flushes between writes', async () => {
		let state = new SuspendedWrites()
		let rendered = []
		let target = {
			iid: 1,
			willUpdate() {
				UpdateQueue.enqueue(this)
			},
			update() {
				rendered.push(state.value)
			},
		}

		runTracked(target, () => trackGet(state, 'value'))
		await state.flush([1, 2, 3])
		assert.deepEqual(rendered, [1, 2, 3])
	})

	await t.test('generator', () => {
		let state = new SuspendedWrites()
		let values = observe(state)
		let iterator = state.generate()
		iterator.next()
		assert.deepEqual(values, [1])
		iterator.next()
		assert.deepEqual(values, [1, 2])
		iterator.next()
		assert.deepEqual(values, [1, 2])
	})
})
