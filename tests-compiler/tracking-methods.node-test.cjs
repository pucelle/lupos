const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const {compileEntry, compileTracking, repositoryRoot} = require('./compiler-test-helpers.cjs')


/** Observe real compiled calls without instrumenting the model implementation. */
test('method tracking distinguishes keys, defaults, argument reads and opt-outs', async t => {
	let {View, Synchronizer} = await compileTracking(t, 'track-methods')
	let {runTracked} = await import('lupos')
	let view = new View()

	/** Count each invalidation synchronously. */
	function observe(read) {
		let count = 0
		runTracked({willUpdate() { count++ }}, read)
		return () => count
	}

	let horizontal = observe(() => view.horizontal())
	let sum = observe(() => view.sum())
	let ignored = observe(() => view.debug())
	let optional = observe(() => view.optional(view.position))
	view.optionalWrite()
	view.moveY()
	assert.deepEqual([horizontal(), sum(), ignored(), optional()], [0, 1, 0, 0])
	view.extract()
	assert.equal(sum(), 1)
	view.move()
	assert.deepEqual([horizontal(), sum(), ignored(), optional()], [1, 2, 0, 1])
	view.copy()
	assert.deepEqual([horizontal(), sum(), ignored(), optional()], [2, 3, 0, 2])

	let sync = new Synchronizer()
	let copies = observe(() => sync.synchronize())
	view.optionalWrite(sync.source)
	assert.equal(copies(), 1)

	let counter = {x: 1, value() {return this.x}, reset() {this.x = 0}}
	let updates = observe(() => view.read(counter))
	view.reset(counter)
	assert.equal(updates(), 1)
})


/** Read compiled markers from a declaration-only package, including overloaded methods. */
test('method declarations preserve class defaults, exclusions and overload keys', t => {
	let root = fs.mkdtempSync(path.join(repositoryRoot, '.compiler-methods-'))
	t.after(() => fs.rmSync(root, {recursive: true, force: true}))

	compileEntry(root, 'model', `
		import {trackMethods, reads, writes, untracked} from 'lupos'
		@trackMethods
		export class Model {
			x = 1
			y = 2
			optional?: number
			@reads('optional') current() {return this.optional}
			sum() {return this.x + this.y}
			@untracked debug() {return this.y}
			@reads('x') read() {return this.x}
			move(): void
			move(delta: number): void
			@writes('x', 'y')
			move(delta = 1) {this.x += delta; this.y += delta}

			// @ts-expect-error invalid tracking key
			@writes('typo') invalid() {}
		}
	`, {declaration: true, emitDeclarationOnly: true, outDir: 'lib'})

	let declaration = fs.readFileSync(path.join(root, 'lib/model.d.ts'), 'utf8')
	assert.match(declaration, /@trackMethods/)
	assert.equal(declaration.match(/@writes x, y/g)?.length, 2)

	compileEntry(root, 'consumer', `
		import type {Model} from './lib/model'
		import type {Observed} from 'lupos'
		export function read(model: Observed<Model>) {return model.read() + model.debug()}
		export function sum(model: Observed<Model>) {return model.sum()}
		export function write(model: Observed<Model>) {model.move(2)}
	`, {outDir: 'out'})

	let js = fs.readFileSync(path.join(root, 'out/consumer.js'), 'utf8')
	assert.match(js, /trackGetOne\(model, "x"\)/)
	assert.match(js, /trackGetOne\(model, ""\)/)
	assert.match(js, /trackSet\(model, "x", "y"\)/)
})


test('keyed reads share a single evaluation of calls, computed receivers and optional receivers', t => {
	let root = fs.mkdtempSync(path.join(repositoryRoot, '.compiler-methods-'))
	t.after(() => fs.rmSync(root, {recursive: true, force: true}))
	compileEntry(root, 'receivers', `
		import {Observed, reads} from 'lupos'
		class Point implements Observed {
			x = 1
			y = 2
			@reads('x', 'y') sum() {return this.x + this.y}
		}
		declare function makePoint(): Observed<Point>
		export function call() {return makePoint().sum()}
		export function at(points: Observed<Point[]>, i: number) {return points[i++].sum()}
		export function optional(point?: Observed<Point>) {return point?.sum()}
	`, {outDir: 'out'})

	let js = fs.readFileSync(path.join(root, 'out/receivers.js'), 'utf8')
	assert.equal(js.match(/makePoint\(\)/g)?.length, 1)
	assert.equal(js.match(/i\+\+/g)?.length, 1)
	assert.match(js, /trackGet\(\$ref_0, "x", "y"\)/)
	assert.match(js, /trackGet\(points\[\$ref_0\], "x", "y"\)/)
	assert.match(js, /trackGet\(point, "x", "y"\)/)
})
