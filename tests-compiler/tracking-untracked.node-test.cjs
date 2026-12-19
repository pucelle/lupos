const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const {compile, compileTracking, repositoryRoot} = require('./compiler-test-helpers.cjs')


/** Verify emitted reads and writes against the actual tracker. */
test('untracked fields retain independent value observation', async t => {
	let {Fields} = await compileTracking(t, 'untracked')
	let {runTracked, trackGet} = await import('lupos')
	let fields = new Fields()
	let options = {active: true}
	let changes = 0
	let ignored = 0
	runTracked({willUpdate() { changes++ }}, () => fields.read(options))
	runTracked({willUpdate() { ignored++ }}, () => {
		trackGet(fields, 'predicate', 'data', 'cache')
		trackGet(options, 'filter')
		trackGet(fields.cache, '')
		trackGet(fields.normal, '')
	})

	fields.change(options)
	assert.equal(changes, 1)
	fields.replace()
	assert.equal(changes, 2)
	assert.equal(ignored, 0)
})


/** Check the marker across independent declaration and consumer compilations. */
test('untracked metadata survives declaration-only emission', t => {
	let root = fs.mkdtempSync(path.join(repositoryRoot, '.compiler-untracked-'))
	t.after(() => fs.rmSync(root, {recursive: true, force: true}))

	/** Compile one project with its own root file. */
	function build(name, source, options) {
		fs.writeFileSync(path.join(root, name + '.ts'), source)
		fs.writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({
			compilerOptions: {
				target: 'ES2024', module: 'ESNext', moduleResolution: 'Bundler',
				strict: true, skipLibCheck: true, ...options,
			},
			files: [name + '.ts'],
		}))

		let result = compile(root)
		assert.equal(result.status, 0, result.output)
	}

	build('model', `
		import {Observed, untracked} from 'lupos'
		export class Model implements Observed {
			/** Existing documentation. */
			@untracked
			ignored = 0
			active = 1
		}
	`, {declaration: true, emitDeclarationOnly: true, outDir: 'lib'})

	let declaration = fs.readFileSync(path.join(root, 'lib/model.d.ts'), 'utf8')
	assert.match(declaration, /@untracked/)
	assert.match(declaration, /Existing documentation/)

	build('consumer', `
		import type {Model} from './lib/model'
		export function read(model: Model) {
			return model.ignored + model.active
		}
		export function update(model: Model) {
			model.ignored++
			model.active++
		}
	`, {outDir: 'out'})

	let js = fs.readFileSync(path.join(root, 'out/consumer.js'), 'utf8')
	assert.doesNotMatch(js, /["']ignored["']/)
	assert.match(js, /trackGetOne\(model, "active"\)/)
	assert.match(js, /trackSetOne\(model, "active"\)/)
})
