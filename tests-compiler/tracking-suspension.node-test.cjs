const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const {pathToFileURL} = require('node:url')
const test = require('node:test')
const {repositoryRoot, compile} = require('./compiler-test-helpers.cjs')


/** Run fresh transformer output with the real Lupos dependency tracker. */
test('reactive writes survive loop suspension and synchronous writes still batch', async t => {
	let directory = fs.mkdtempSync(path.join(repositoryRoot, '.compiler-suspension-'))
	t.after(() => fs.rmSync(directory, {recursive: true, force: true}))
	fs.copyFileSync(path.join(repositoryRoot, 'tests/src/lupos/tracking/suspension.ts'), path.join(directory, 'src.ts'))
	fs.writeFileSync(path.join(directory, 'tsconfig.json'), JSON.stringify({
		compilerOptions: {
			module: 'ESNext', moduleResolution: 'Bundler', target: 'ES2024',
			strict: true, skipLibCheck: true, outDir: 'out',
		},
		include: ['src.ts'],
	}))

	let result = compile(directory)
	assert.equal(result.status, 0, result.output)
	let {SuspendedWrites} = await import(pathToFileURL(path.join(directory, 'out/src.js')).href)
	// The development tracker schedules its cycle checks on the next frame.
	let frame = globalThis.requestAnimationFrame
	globalThis.requestAnimationFrame = callback => setTimeout(() => callback(performance.now()), 0)
	t.after(() => {
		if (frame) {
			globalThis.requestAnimationFrame = frame
		}
		else {
			delete globalThis.requestAnimationFrame
		}
	})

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
