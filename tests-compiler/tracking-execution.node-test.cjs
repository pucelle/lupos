const assert = require('node:assert/strict')
const test = require('node:test')
const {compileTracking} = require('./compiler-test-helpers.cjs')


/** Check subscriptions and notification values as well as the generated fixtures. */
test('tracking follows evaluated expressions and completed writes', async t => {
	let {Collections, Execution, KeyedCollections} = await compileTracking(t, 'execution')
	let {beginTrack, endTrack, trackGet, runTracked} = await import('lupos')

	/** Inspect exactly which receiver and key a render consumed. */
	function capture(read) {
		let tracker = beginTrack({willUpdate() {}})
		try {
			read()
			return tracker.dependencies
		}
		finally {
			endTrack()
		}
	}

	/** Collect the value visible to subscribers at notification time. */
	function observe(obj, key) {
		let seen = []
		runTracked({willUpdate() { seen.push(obj[key]) }}, () => trackGet(obj, key))
		return seen
	}

	await t.test('array membership and item fields have independent dependencies', () => {
		let state = new Collections()
		let deps = capture(() => state.read())
		for (let key of ['items', 'generic', 'optional', 'visible', 'plain']) {
			let list = state[key]
			assert.ok(deps.has(list, ''), key)
			assert.equal(deps.has(list[0], 'value'), false, key)
		}

		assert.ok(deps.has(state.nested, 0))
		assert.equal(deps.has(state.hidden, ''), false)
		assert.ok(deps.has(state.hidden[0], 'value'))
		state.optional = null
		assert.ok(capture(() => state.read()).has(state, 'optional'))
	})

	await t.test('inserting unobserved items still notifies the array subscriber', () => {
		let state = new Collections()
		let changes = ['items', 'generic', 'optional', 'visible', 'hidden'].map(key => observe(state[key], ''))
		state.append()
		assert.deepEqual(changes.map(seen => seen.length), [1, 1, 1, 1, 0])
	})

	await t.test('map keys and values retain independent policies across iteration and callbacks', () => {
		let state = new KeyedCollections()
		for (let method of ['entries', 'positions', 'mapCallback', 'lookup']) {
			let deps = capture(() => state[method]())
			let collection = method === 'positions' ? state.inverse : state.map
			assert.equal(deps.has(collection, ''), method !== 'lookup', method)
			assert.equal(deps.has(state.key, 'value'), false, method)
			assert.ok(deps.has(state.model, 'value'), method)
		}
	})

	await t.test('explicit map type arguments override inferred class policies', () => {
		let state = new KeyedCollections()
		let deps = capture(() => state.overriddenFields())
		assert.ok(deps.has(state.overrides, ''))
		assert.equal(deps.has(state.model, 'value'), false)
		assert.ok(deps.has(state.key, 'value'))
	})

	await t.test('nullable maps and sets track membership without subscribing to item fields', () => {
		let state = new KeyedCollections()
		for (let [method, name] of [['optionalLookup', 'optional'], ['setCallback', 'set'], ['setEntries', 'plain']]) {
			let deps = capture(() => state[method]())
			assert.ok(deps.has(state[name], ''), method)
			assert.equal(deps.has(state.key, 'value'), false, method)
		}
		state.optional = null
		assert.equal(state.optionalLookup(), undefined)
	})

	await t.test('empty maps and sets notify readers after the first insertion', () => {
		let state = new KeyedCollections()
		state.map.clear()
		state.set.clear()
		state.plain.clear()
		let updates = []
		for (let method of ['mapCallback', 'setCallback', 'setEntries']) {
			runTracked({willUpdate() { updates.push(method) }}, () => state[method]())
		}
		state.insert()
		assert.deepEqual(updates.sort(), ['mapCallback', 'setCallback', 'setEntries'])
	})

	await t.test('writes through map lookups and callbacks respect item opt-outs', () => {
		let state = new KeyedCollections()
		let silent = observe(state.key, 'value')
		let active = observe(state.model, 'value')
		state.change()
		assert.equal(state.key.value, 4)
		assert.deepEqual(silent, [])
		assert.deepEqual(active, [3])
	})

	await t.test('class prototypes are stable for dot and literal element access', () => {
		let state = new Execution()
		assert.equal(capture(() => state.overridesAnd).has(Execution, 'prototype'), false)
		assert.equal(capture(() => state.basePrototype).has(Execution, 'prototype'), false)
	})

	await t.test('ordinary fields named prototype remain observable', () => {
		let state = new Execution()
		let data = {prototype: 1}
		assert.ok(capture(() => state.readPrototype(data)).has(data, 'prototype'))
	})

	await t.test('short-circuit conditions preserve the dependency on both outcomes', () => {
		let state = new Execution()
		for (let flag of [true, false]) {
			state.flag = flag
			for (let name of ['and', 'or', 'negated']) {
				let deps = capture(() => state[name]())
				assert.ok(deps.has(state, 'flag'))
				assert.ok(deps.has(state, 'a'), name)
				assert.equal(deps.has(state, 'b'), name !== 'or' && flag)
			}
		}
	})

	await t.test('empty loops and unselected cases cannot evaluate nested receivers', () => {
		let state = new Execution()
		for (let read of [() => state.map(), () => state.loop(), () => state.select(3), () => state.label(1)]) {
			assert.equal(capture(read).has(state, 'item'), false)
		}

		state.list = new Array(3)
		assert.equal(capture(() => state.map()).has(state, 'item'), false)
		state.list = [1, 2]
		state.item = {sub: {x: 3}}
		for (let read of [() => state.map(), () => state.loop(), () => state.select(2), () => state.label(3)]) {
			assert.ok(capture(read).has(state.item.sub, 'x'))
		}
	})

	await t.test('repeated reads follow changing receivers', () => {
		let state = new Execution()
		let rows = [{sub: {x: 1}}, {sub: {x: 2}}]
		for (let mapped of [false, true]) {
			let deps = capture(() => assert.deepEqual(state.changing(rows, mapped), [1, 2]))
			for (let row of rows) {
				assert.ok(deps.has(row, 'sub'))
				assert.ok(deps.has(row.sub, 'x'))
			}
		}
	})

	await t.test('a stable parent can expose different children on successive visits', () => {
		for (let mapped of [false, true]) {
			let state = new Execution()
			let first = {x: 1}
			let second = {x: 2}
			let row = {sub: first}
			let rows = [row, row]
			Object.defineProperty(rows, 1, {
				get() {
					row.sub = second
					return row
				},
			})

			let deps = capture(() => assert.deepEqual(state.changing(rows, mapped), [1, 2]))
			assert.ok(deps.has(first, 'x'))
			assert.ok(deps.has(second, 'x'))
		}
	})

	await t.test('labeled break and continue notify before leaving the inner loop', () => {
		let state = new Execution()
		let seen = observe(state, 'a')
		state.list = [2, 3]
		state.jump(false)
		assert.deepEqual(seen, [2])
		state.jump(true)
		assert.deepEqual(seen, [2, 2, 3])
	})

	await t.test('getter evaluation and optional computed keys remain lazy', () => {
		let state = new Execution()
		let calls = 0
		let key = () => {
			calls++
			return 'sub'
		}

		assert.equal(state.optional(), undefined)
		assert.equal(state.getOptional(), undefined)
		assert.equal(state.count, 1)
		assert.equal(state.optionalKey(key), undefined)
		assert.equal(calls, 0)
		assert.deepEqual(state.getRepeated(), [])
		assert.equal(state.count, 1)

		state.item = {sub: {x: 3}}
		state.list = [1, 2]
		assert.ok(capture(() => state.getOptional()).has(state.item.sub, 'x'))
		assert.equal(state.count, 2)
		assert.deepEqual(state.getRepeated(), [4, 5])
		assert.equal(state.count, 4)
		assert.ok(capture(() => state.optionalKey(key)).has(state.item.sub, 'x'))
		assert.equal(calls, 1)
	})

	await t.test('getters preserve their position relative to arguments and earlier operands', () => {
		let state = new Execution()
		assert.equal(state.getKey(() => assert.fail()), undefined)
		assert.equal(state.count, 1)
		assert.equal(state.ordered(() => {
			state.item = {sub: {x: 4}}
			return 1
		}), 5)
		assert.equal(state.count, 2)
		assert.ok(capture(() => state.getKey(() => 'sub')).has(state.item.sub, 'x'))
		assert.equal(state.count, 3)
	})

	await t.test('dynamic writes and early exits retain their execution boundaries', () => {
		let state = new Execution()
		let seen = observe(state, 'a')
		let values = observe(state.values, 'x')
		let first = observe(state.values, 0)
		state.list = [3, 4]
		assert.deepEqual(state.mapWrites(), [3, 4])
		assert.deepEqual(first, [3])
		state.indexed([])
		state.indexed(['y'])
		assert.deepEqual(values, [])
		state.indexed(['x'])
		assert.deepEqual(values, [1])
		state.list = [-1, 0, 1]
		state.exit()
		assert.deepEqual(seen, [])
		state.list = [5, 0, 1]
		state.exit()
		assert.deepEqual(seen, [5])
	})

	await t.test('synchronous writes batch and flush only if reached', () => {
		let state = new Execution()
		let seen = observe(state, 'a')
		state.add()
		state.each()
		state.switchWrite(3)
		state.list = new Array(2)
		state.each()
		state.list = [-1, 0]
		state.add()
		assert.deepEqual(seen, [])

		state.list = [1, 2]
		state.add()
		state.each()
		state.switchWrite(2)
		state.same()
		assert.deepEqual(seen, [4, 2, 3, 3])

		state.list = [0]
		state.stop()
		state.list = [2, 5, 0, 6]
		state.stop()
		assert.deepEqual(seen, [4, 2, 3, 3, 5])
	})

	await t.test('logical assignment preserves short-circuiting, result and reference', () => {
		let state = new Execution()
		let seen = observe(state, 'a')
		assert.equal(state.orAssign(), 1)
		assert.equal(state.andAssign(), 3)
		state.a = 0
		assert.equal(state.andAssign(), 0)
		assert.equal(state.orAssign(), 3)
		assert.deepEqual(seen, [3, 3])

		let calls = 0
		let key = () => {
			calls++
			return 'x'
		}

		let values = observe(state.values, 'x')
		assert.equal(state.assign(key, () => 0), 0)
		assert.equal(state.assign(key, () => assert.fail()), 0)
		assert.equal(calls, 2)
		assert.deepEqual(values, [0])
	})
})
