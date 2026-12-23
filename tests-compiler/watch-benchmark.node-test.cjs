const assert = require('node:assert/strict')
const {spawnSync} = require('node:child_process')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const {repositoryRoot} = require('./compiler-test-helpers.cjs')


test('watch profile counts realpath hits independently for each build', async t => {
	let api = require('../cli/compiler/out/compiler/watch-realpath')
	let original = api.withWatchRealpaths
	t.after(() => api.withWatchRealpaths = original)

	let {countRealpaths, oldSpaceMiB} = await import('../scripts/watch-metrics.mjs')
	let counts = countRealpaths()
	let host = {
		realpath: name => name,
		setTimeout: callback => callback,
	}

	let update
	api.withWatchRealpaths(host, () => {
		host.realpath('view.ts')
		host.realpath('view.ts')
		update = host.setTimeout(() => host.realpath('view.ts'), 250)
	})
	assert.deepEqual(counts(), {requests: 2, hits: 1})
	update()
	assert.deepEqual(counts(), {requests: 1, hits: 0})
	assert.ok(oldSpaceMiB() > 0)
})


test('watch benchmark isolates writes and detects a retained program without the WoW checkout', t => {
	let root = fs.mkdtempSync(path.join(repositoryRoot, '.compiler-benchmark-'))
	t.after(() => fs.rmSync(root, {recursive: true, force: true}))
	fs.mkdirSync(path.join(root, 'src'))
	fs.writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({
		compilerOptions: {
			module: 'ESNext', moduleResolution: 'Bundler', target: 'ES2024',
			rootDir: 'src', outDir: 'out', types: [], strict: true, skipLibCheck: true,
		},
		include: ['src/**/*.ts'],
	}))

	let original = 'export const value = 1'
	let file = path.join(root, 'src/value.ts')
	fs.writeFileSync(file, original)

	// Keep the process with the deliberately leaked program isolated from other tests.
	let result = spawnSync(process.execPath, ['--expose-gc', '--input-type=module', '-e', `
		import assert from "node:assert/strict"
		import {createRequire} from "node:module"
		import {createWatchWorkload} from "./scripts/watch-workload.mjs"

		let require = createRequire(import.meta.url)
		let {MirrorSemanticService} = require("lupos/mirror-provider")
		let {root, measure, outputs} = createWatchWorkload(process.argv[1], true)
		let file = root + "/src/value.ts"
		await measure("initial", file, "export const value = 1")
		await measure("edit", file, "export const value = 2")
		assert.match(outputs.get(root + "/out/value.js"), /value = 2/)

		let release = MirrorSemanticService.prototype.releaseQueryCaches
		MirrorSemanticService.prototype.releaseQueryCaches = function() {
			globalThis.leakedProgram ??= this.program
			release.call(this)
		}

		await measure("leak", file, "export const value = 3")
		await assert.rejects(measure("next", file, "export const value = 4"), /obsolete native program/)
	`, root], {cwd: repositoryRoot, encoding: 'utf8'})

	assert.equal(result.status, 0, result.stderr)
	assert.equal(fs.readFileSync(file, 'utf8'), original)
	assert.equal(fs.existsSync(path.join(root, 'out')), false)
})
