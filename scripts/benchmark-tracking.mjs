import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import ts from 'typescript'
import transform from 'lupos/transformer'


const require = createRequire(import.meta.url)
const {CompilerDiagnosticModifier} = require('../cli/compiler/out/patch')


/** Use the built tracker with production checks and the actual compiled loop fixture. */
async function loadTracker() {
	let file = new URL('../web/out/observer/dependency-tracker.js', import.meta.url)
	let source = readFileSync(file, 'utf8')
		.replace(/import \{ IN_DEV \} from .*?;/, 'const IN_DEV = false')
		.replace(/from "([.][^"]+)"/g, (_, path) => 'from "' + new URL(path, file) + '"')

	assert.ok(source.includes('const IN_DEV = false'))
	let fixture = readFileSync(new URL('../tests/out/lupos/tracking/execution.js', import.meta.url), 'utf8')
		.replace(/^import .*$/gm, '')

	return import('data:text/javascript;base64,' + Buffer.from(source + '\n' + fixture).toString('base64'))
}


/** Median elapsed time per operation after four warmup rounds. */
function measure(work, iterations, scale = 1e6) {
	let samples = []
	for (let round = 0; round < 15; round++) {
		let start = performance.now()
		for (let i = 0; i < iterations; i++) {
			work(i)
		}
		if (round >= 4) {
			samples.push((performance.now() - start) * scale / iterations)
		}
	}

	return +samples.sort((a, b) => a - b)[5].toFixed(2)
}


/** Exercise fixed and grouped calls with overlapping subscriptions. */
async function runtime() {
	let {Execution, trackGetOne, trackSetOne, trackGet, trackSet, runTracked, beginTrack, endTrack} = await loadTracker()
	let state = new Execution()
	state.item = {sub: {x: 1}}
	state.list = Array.from({length: 32}, (_, i) => i + 1)

	let reads = Array.from({length: 16}, () => ({}))
	let empty = {}, single = {}, several = {}, wildcard = {}, multi = {}
	let hits = 0
	let watch = () => ({willUpdate() { hits++ }})
	let observer = watch()
	runTracked(watch(), () => trackGetOne(single, 'x'))
	for (let i = 0; i < 8; i++) {
		runTracked(watch(), () => trackGetOne(several, 'x'))
	}
	runTracked(watch(), () => trackGetOne(wildcard, ''))
	runTracked(watch(), () => trackGet(multi, 'x', 'y'))
	trackSet(multi, 'x', 'y')
	let notifications = hits

	let results = {
		notifications,
		stable: measure(() => runTracked(observer, () => {
			for (let i = 0; i < 3; i++) {
				trackGetOne(reads[i], 'scene')
				trackGetOne(reads[i], 'world')
				trackGetOne(reads[i], 'scene')
			}
		}), 50000),
		branch: measure(i => runTracked(observer, () => {
			trackGetOne(reads[i & 1], 'x')
			trackGetOne(reads[2], 'y')
		}), 40000),
		map32: measure(() => runTracked(observer, () => state.map()), 5000),
		add32: measure(() => state.add(), 90000),
	}

	beginTrack(observer)
	results.read = measure(i => trackGetOne(reads[i & 15], 'x'), 500000)
	results.readTwo = measure(i => trackGet(reads[i & 15], 'x', 'y'), 300000)
	results.empty = measure(() => trackSetOne(empty, 'x'), 500000)
	results.single = measure(() => trackSetOne(single, 'x'), 250000)
	results.eight = measure(() => trackSetOne(several, 'x'), 120000)
	results.wildcard = measure(() => trackSetOne(wildcard, 'x'), 250000)
	results.group = measure(() => trackSet(multi, 'x', 'y'), 150000)
	results.whole = measure(() => trackSetOne(multi, ''), 150000)
	results.mixed = measure(() => {
		trackGetOne(reads[0], 'x')
		trackGetOne(reads[1], 'x')
		trackGet(reads[2], 'x', 'y')
		trackGetOne(reads[3], 'x')
		trackGetOne(reads[4], 'x')
		trackSetOne(empty, 'x')
		trackSetOne(single, 'x')
		trackSet(multi, 'x', 'y')
		trackSetOne(wildcard, 'x')
		trackSetOne(single, 'x')
	}, 40000)
	endTrack()
	assert.ok(hits > notifications)

	return results
}


/** Re-emit a type-checked class with many repeated reads and conditional branches. */
function compiler() {
	let file = resolve('tracking-benchmark.ts').replaceAll('\\', '/')
	let fields = Array.from({length: 192}, (_, i) => 'p' + i)
	let source = [
		"import type {Observed} from 'lupos'",
		'export class Model implements Observed {',
		...fields.map(name => name + ' = 1'),
		'read(flag: boolean) {',
		'let sum = 0',
		...fields.map(name => 'sum += this.' + name),
		...fields.map(name => 'if (flag) {sum += this.' + name + ' + this.' + name + '}'),
		'return sum',
		'}',
		'}',
	].join('\n')

	let options = {
		module: ts.ModuleKind.ESNext,
		moduleResolution: ts.ModuleResolutionKind.Bundler,
		target: ts.ScriptTarget.ES2024,
		strict: true,
		skipLibCheck: true,
	}
	let host = ts.createCompilerHost(options)
	let read = host.readFile
	host.readFile = name => name.replaceAll('\\', '/') === file ? source : read(name)
	let program = ts.createProgram([file], options, host)
	let extras = {
		program: {getProgram: () => program},
		compileToESM: false,
		embedSVG: false,
		compilerDiagnosticModifier: new CompilerDiagnosticModifier(),
	}

	let output
	let emit = () => program.emit(program.getSourceFile(file), (_, js) => output = js, undefined, false, {
		before: [context => transform(context, extras)],
	})
	let emitMs = measure(emit, 2, 1)
	assert.equal(output.match(/trackGet\(/g)?.length, 1)
	return emitMs
}


console.log(JSON.stringify({runtimeNs: await runtime(), emitMs: compiler()}))
