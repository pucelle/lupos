import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {existsSync, mkdirSync, writeFileSync} from 'node:fs'
import {createRequire} from 'node:module'
import {cpus} from 'node:os'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import ts from 'typescript'


const require = createRequire(import.meta.url)
const {CompilerDiagnosticModifier} = require('../cli/compiler/out/patch')
const PROJECTS = {
	fixtures: 'tests',
	'lupos.html': '../lupos.html/web',
	'lupos.paint': '../lupos.paint',
	'ff-uix': '../ff-uix',
}
const SIZES = [16, 64, 192]
export const RECEIVER_CASES = ['read', 'write', 'mixed', 'keyed', 'declaration', 'untracked']
	.map(kind => 'receivers-' + kind + '-192')
const ACCESS_CASES = ['collections', 'receivers', 'calls', 'locals', 'manual', 'assignments']
const CASES = ['plain', 'fields', 'repeated', 'chains', 'conditions', 'loops', 'methods', 'classes', 'html', 'paint', 'mixed']
export const DIRECTORY = resolve('.compiler-profiles')


/** Isolate checker caches, transformer registrations and V8 warmup between cases. */
export function runCases(url, mode, flags = []) {
	let name = process.argv.find(arg => arg.startsWith('--case='))?.slice(7)
	let cases = [...Object.keys(PROJECTS), ...CASES.flatMap(kind => SIZES.map(n => kind + '-' + n))]
	cases.push(...RECEIVER_CASES, ...ACCESS_CASES.map(kind => kind + '-192'))

	if (name) {

		// Additional sizes for measuring how mirror lookups scale with template count.
		let templateCase = /^(html|paint|mixed)-(128|384)$/.test(name)
		assert.ok(cases.includes(name) || templateCase, 'Unknown workload ' + name)
		cases = [name]
	}
	else if (mode === 'profile') {
		cases = cases.filter(id => id in PROJECTS || id.endsWith('-192'))
	}

	mkdirSync(DIRECTORY, {recursive: true})
	let report = {
		node: process.version,
		typescript: ts.version,
		cpu: cpus()[0].model,
		mode,
		flags,
		cases: {},
	}

	for (let id of cases) {
		let prefix = name || flags.length ? 'target-' : ''
		let child = spawnSync(process.execPath, ['--expose-gc', fileURLToPath(url), '--worker', id, ...flags], {
			env: {...process.env, LUPOS_PROFILE_PREFIX: prefix},
			encoding: 'utf8',
			stdio: ['ignore', 'pipe', 'inherit'],
			maxBuffer: 16 * 1024 * 1024,
		})
		if (child.error) {
			throw child.error
		}
		assert.equal(child.status, 0, id + ' failed')
		let result = JSON.parse(child.stdout)
		report.cases[id] = result
		console.log(id, result.summary)
		let suffix = [name, ...flags.map(flag => flag.slice(2))].filter(Boolean)
		let file = [mode, ...suffix].join('-') + '.json'
		writeFileSync(join(DIRECTORY, file), JSON.stringify(report, null, 2) + '\n')
	}
}


/** Build a complete project or one in-memory module, always emitting JavaScript only. */
export function prepare(id) {
	let start = performance.now()
	let program = id in PROJECTS ? project(PROJECTS[id]) : synthetic(id)
	let createMs = performance.now() - start
	let check = performance.now()
	let diagnostics = program.getSemanticDiagnostics()
	let checkMs = performance.now() - check
	let files = program.getSourceFiles().filter(file => !file.isDeclarationFile && !program.isSourceFileFromExternalLibrary(file))
	let nodes = 0

	/** Count the original AST outside all timed passes. */
	function visit(node) {
		nodes++
		ts.forEachChild(node, visit)
	}

	files.forEach(visit)
	assert.ok(files.length)
	if (!(id in PROJECTS)) {
		assert.equal(diagnostics.length, 0, diagnostics.map(d => ts.flattenDiagnosticMessageText(d.messageText, ' ')).join('\n'))
	}

	return {
		program,
		files,
		stats: {createMs, checkMs, files: files.length, nodes, rawSemanticDiagnostics: diagnostics.length},
	}
}


/** Preserve the project's module resolution and source selection without writing its build artifacts. */
function project(directory) {
	let path = resolve(directory, 'tsconfig.json')
	let config = ts.readConfigFile(path, ts.sys.readFile)
	assert.ok(!config.error, 'Missing project ' + path)
	let parsed = ts.parseJsonConfigFileContent(config.config, ts.sys, resolve(directory))
	assert.deepEqual(parsed.errors.map(d => d.messageText), [])
	let options = {
		...parsed.options,
		composite: false,
		incremental: false,
		tsBuildInfoFile: undefined,
		declaration: false,
		noEmit: false,
		noEmitOnError: false,
	}

	return ts.createProgram(parsed.fileNames, options)
}


/** Keep each size independent, including any mirror program built by the transformer. */
function synthetic(id) {
	let parts = id.split('-')
	let size = parts.pop()
	let kind = parts.join('-')
	let source = sourceFor(kind, Number(size))
	let file = resolve('transformer-workload.ts').replaceAll('\\', '/')
	let paint = resolve('../lupos.paint/out/index.d.ts')
	if (kind === 'paint' || kind === 'mixed') {
		assert.ok(existsSync(paint), 'Build lupos.paint first')
	}

	let options = {
		module: ts.ModuleKind.ESNext,
		moduleResolution: ts.ModuleResolutionKind.Bundler,
		target: ts.ScriptTarget.ES2024,
		strict: true,
		skipLibCheck: true,
		paths: {'lupos.paint': [paint]},
	}
	let host = ts.createCompilerHost(options)
	let read = host.readFile
	let exists = host.fileExists
	let sources = new Map([[file, source]])
	if (kind === 'receivers-declaration') {
		sources.set(resolve('receiver-model.d.ts').replaceAll('\\', '/'), [
			'/** @trackMethods */',
			'export declare class Model {',
			'read(): number',
			'/** @writes */',
			'write(): void',
			'}',
		].join('\n'))
	}
	host.readFile = path => sources.get(path.replaceAll('\\', '/')) ?? read(path)
	host.fileExists = path => sources.has(path.replaceAll('\\', '/')) || exists(path)
	return ts.createProgram([file], options, host)
}


/** Scale the number of sites while keeping each nested loop bounded. */
function sourceFor(kind, size) {
	let repeat = fn => Array.from({length: size}, (_, i) => fn(i)).join('\n')
	let observed = "import type {Observed} from 'lupos'\n"
	if (kind === 'classes') {
		return observed + repeat(i => 'export class C' + i + ' implements Observed {private n = 0; get() {return this.n} set(v: number) {this.n = v}}')
	}

	if (['html', 'paint', 'mixed'].includes(kind)) {
		let html = '<Card .width=${this.x} @click=${this.hit} />'
		let paint = '<Rect .width=${this.x} .height=${this.x} @click=${this.hit} />'
		let lines = [observed, 'export class View implements Observed { x = 1; hit() {}']
		if (kind !== 'paint') {
			lines.unshift("import {html, Component} from 'lupos.html'\nclass Card extends Component {width = 0}")
			lines.push('htmlView() {return html`' + html.repeat(size) + '`}')
		}
		if (kind !== 'html') {
			lines.unshift("import {paint, Rect} from 'lupos.paint'")
			lines.push('paintView() {return paint`' + paint.repeat(size) + '`}')
		}
		return lines.join('\n') + '\n}'
	}

	if (kind.startsWith('receivers-')) {
		let method = kind === 'receivers-write' ? 'this.model.write()'
			: kind === 'receivers-mixed' ? 'let v = this.model.read(); this.model.write(); return v'
			: 'return this.model.read()'
		let marker = kind === 'receivers-keyed' ? "@reads('x', 'y')"
			: kind === 'receivers-untracked' ? '@untracked' : ''
		let model = kind === 'receivers-declaration' ? "import {Model} from './receiver-model'"
			: '@trackMethods class Model {x=0; y=1; ' + marker + ' read() {return this.x + this.y} @writes write() {this.x++}}'
		return [
			"import {Observed, trackMethods, writes, reads, untracked} from 'lupos'",
			model,
			'export class View implements Observed {model = new Model()',
			repeat(i => 'm' + i + '() {' + method + '}'),
			'}',
		].join('\n')
	}

	let fields = 'x = 1'
	let body
	switch (kind) {
		case 'receivers':
			return "import {Observed, trackMethods, writes} from 'lupos'\n"
				+ '@trackMethods class Model {read() {return 1} @writes write() {}}\n'
				+ 'export class View implements Observed {model = new Model()\n'
				+ repeat(i => 'm' + i + '() {let v = this.model.read(); this.model.write(); return v}') + '}'
		case 'collections':
			fields = 'items = new Map<number, number>()'
			body = repeat(i => 'sum += this.items.get(' + i + ') ?? 0')
			break
		case 'calls':
			fields = 'x = 1; add(x: number, y: number, z: number) {return x + y + z}'
			body = repeat(i => 'sum += this.add(this.x, sum, ' + i + ')')
			break
		case 'locals':
			body = repeat(i => 'let x' + i + ' = sum + ' + i + '; sum += x' + i)
			break
		case 'manual':
			return observed + "import {trackGet} from 'lupos'\n"
				+ 'export class View implements Observed {x = 1\n'
				+ repeat(i => 'read' + i + '() {trackGet(this, "x"); return this.x + this.x}') + '}'
		case 'assignments':
			body = repeat(i => 'sum = (sum + ' + i + ') * 2; sum ^= ' + i)
			break
		case 'plain':
		case 'fields':
			fields = repeat(i => 'p' + i + ' = 1')
			body = repeat(i => 'sum += this.p' + i)
				+ '\n' + repeat(i => 'if (flag) {sum += this.p' + i + ' + this.p' + i + '}')
			break
		case 'repeated':
			body = repeat(() => 'sum += this.x + this.x')
			break
		case 'chains':
			fields = 'x = {a: {b: {c: {d: 1}}}}'
			body = repeat(() => 'sum += this.x.a.b.c.d')
			break
		case 'conditions':
			body = 'if (flag) {'.repeat(size) + 'sum += this.x' + '} else {sum += this.x}'.repeat(size)
			break
		case 'loops':
			body = repeat(() => 'for (let i of [1, 2]) {for (let j of [i]) {if (flag) {sum += this.x + j}}}')
			break
		case 'methods':
			return observed + 'export class View implements Observed {x = 1\n' + repeat(i => 'm' + i + '() {return this.x}') + '}'
		default:
			throw new Error(kind)
	}

	let header = kind === 'plain' ? 'export class View' : observed + 'export class View implements Observed'
	return [header + ' {', fields, 'read(flag: boolean) {let sum = 0', body, 'return sum', '}', '}'].join('\n')
}


/** Use the same in-memory sink and JS-only emission for TypeScript and Lupos. */
export function emit(program, transform, capture, onOutput) {
	let extras = {
		program: {getProgram: () => program},
		compileToESM: false,
		embedSVG: false,
		compilerDiagnosticModifier: new CompilerDiagnosticModifier(),
	}
	let directMs = 0
	let characters = 0
	let before = transform ? [context => {
		let start = performance.now()
		let apply = transform(context, extras)
		directMs += performance.now() - start

		// Named boundary also separates the Lupos stack in CPU and allocation profiles.
		return function runLupos(file) {
			let start = performance.now()
			let output = apply(file)
			directMs += performance.now() - start
			capture?.(output)
			return output
		}
	}] : []

	let result = program.emit(undefined, (name, js) => {
		if (name.endsWith('.js')) {
			characters += js.length
			onOutput?.(name, js)
		}
	}, undefined, false, {before})
	assert.ok(!result.emitSkipped && characters > 0)
	return {directMs, characters}
}


/** Median of samples, including an even number of runs. */
export function median(values) {
	let sorted = [...values].sort((a, b) => a - b)
	let mid = Math.floor(sorted.length / 2)
	return (sorted[mid] + sorted[(sorted.length - 1) >> 1]) / 2
}
