import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {spawnSync} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import ts from 'typescript'
import {emit, median, prepare, RECEIVER_CASES} from './transformer-workloads.mjs'


const require = createRequire(import.meta.url)
const {CompilerDiagnosticModifier} = require('../cli/compiler/out/patch')
const [before, after, mode, ...cases] = process.argv.slice(2)
const rounds = Number(process.env.LUPOS_ROUNDS ?? 8)
assert.ok(before && after, 'Supply two compiled transformer directories and a benchmark mode.')
const paths = [before, after].map(path => resolve(path))
const builds = paths.map(path => ({
	transform: require(path).default,
	mirror: require(resolve(path, 'mirror-provider')),
}))


assert.ok(Number.isInteger(rounds) && rounds >= 2)
assert.ok(['warm', 'mirror', 'documents', 'diagnostics', 'watch', 'cold'].includes(mode))

for (let id of cases.length ? cases : ['lupos.paint', 'lupos.html', 'ff-uix', 'fixtures', ...RECEIVER_CASES]) {
	if (process.env.LUPOS_COLD_WORKER) {
		let state = prepare(id)
		console.log(JSON.stringify(emit(state.program, builds[Number(process.env.LUPOS_COLD_WORKER) - 1].transform)))
		break
	}

	let state = prepare(id)
	let hashes = builds.map(build => digest(build, state))
	assert.equal(hashes[0], hashes[1], id + ' changed JavaScript')

	let cleanup = []
	let run = builds.map((build, index) => makeRunner(build, state, id, index, cleanup))
	let samples = [[], []]
	let control = []
	for (let i = 0; i < rounds; i++) {
		for (let index of i % 4 === 0 || i % 4 === 3 ? [0, 1] : [1, 0]) {
			samples[index].push(run[index]())
		}

		if (process.env.LUPOS_CONTROL) {
			control.push(run[1]() - run[1]())
		}
	}

	for (let restore of cleanup) {
		restore()
	}

	let delta = samples[1].map((time, i) => time - samples[0][i])
	console.log(JSON.stringify({
		id, mode, rounds, hash: hashes[0],
		before: median(samples[0]), after: median(samples[1]), delta: median(delta),
		faster: delta.filter(time => time < 0).length,
		control: control.length ? median(control) : undefined,
	}))
}


/** Include names and content, and verify every project before timing. */
function digest(build, state) {
	let hash = createHash('sha256')
	emit(state.program, build.transform, undefined, (name, code) => hash.update(name).update('\0').update(code))
	return hash.digest('hex')
}


/** Time the selected work independently of TypeScript printing and semantic setup. */
function makeRunner(build, {program, files}, id, index, cleanup) {
	let options = program.getCompilerOptions()
	let host = ts.createCompilerHost(options)
	let extras = {
		program: {getProgram: () => program},
		compileToESM: false,
		embedSVG: false,
		compilerDiagnosticModifier: new CompilerDiagnosticModifier(),
	}

	if (mode === 'cold') {
		return () => {
			let child = spawnSync(process.execPath, [fileURLToPath(import.meta.url), ...paths, mode, id], {
				env: {...process.env, LUPOS_COLD_WORKER: String(index + 1)},
				encoding: 'utf8',
			})
			assert.equal(child.status, 0, child.stderr)
			return JSON.parse(child.stdout).directMs
		}
	}

	if (mode === 'watch') {
		return makeWatchRunner(build, program, host, files)
	}

	// Measure a large repeated stage separately to resolve small gains obscured by other compiler work.
	let measured = 0
	if (process.env.LUPOS_STAGE) {
		let [file, type, method] = process.env.LUPOS_STAGE.split(':')
		let target = require(resolve(paths[index], file))[type]
		let owner = target.prototype ?? target
		let original = owner[method]
		assert.equal(typeof original, 'function')
		cleanup.push(() => {
			owner[method] = original
		})
		owner[method] = function(...args) {
			let start = performance.now()
			let result = original.apply(this, args)
			measured += performance.now() - start
			return result
		}
	}

	return () => {
		measured = 0
		let start = performance.now()
		if (mode === 'mirror') {
			let service = new build.mirror.MirrorSemanticService(program, host)
			for (let file of files) {
				service.getContext(file)
			}
		}
		else if (mode === 'diagnostics') {
			let service = new build.mirror.MirrorSemanticService(program, host)
			let contexts = files.map(file => service.getContext(file)).filter(Boolean)
			start = performance.now()
			for (let context of contexts) {
				service.getSemanticDiagnostics(context)
			}
		}
		else if (mode === 'documents') {
			for (let file of files) {
				build.mirror.buildTypeScriptMirror(ts, program, file)
			}
		}
		else {
			let result = ts.transform(files, [context => build.transform(context, extras)], options)
			result.dispose()
		}

		return process.env.LUPOS_STAGE ? measured : performance.now() - start
	}
}


/** Reuse unchanged sources and alternate one source edit between consecutive revisions. */
function makeWatchRunner(build, program, host, files) {
	let options = program.getCompilerOptions()
	let previous = build.mirror.getMirrorSemanticService(program, host)
	let file = files.find(source => previous.getContext(source)) ?? files[0]
	let original = host.getSourceFile
	let sources = new Map()
	let revision = 0
	host.getSourceFile = (name, language, onError, fresh) => {
		if (name === file.fileName) {
			let text = file.text + (revision % 2 ? '\n// edit' : '')
			return ts.createSourceFile(name, text, language, true)
		}

		// Program lookups can return redirects. Cache only files produced by the host.
		let key = host.getCanonicalFileName(name)
		if (fresh || !sources.has(key)) {
			sources.set(key, original(name, language, onError, fresh))
		}

		return sources.get(key)
	}

	return () => {
		revision++
		let next = ts.createProgram(program.getRootFileNames(), options, host, program)
		let updated = next.getSourceFile(file.fileName)
		assert.notEqual(updated.text, program.getSourceFile(file.fileName).text)
		let start = performance.now()
		let service = build.mirror.getMirrorSemanticService(next, host, program)
		service.getContext(updated)
		program = next
		return performance.now() - start
	}
}
