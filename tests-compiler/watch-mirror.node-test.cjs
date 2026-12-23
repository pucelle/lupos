const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const ts = require('typescript')
const {repositoryRoot} = require('./compiler-test-helpers.cjs')
const {CompilerDiagnosticModifier, patchHost} = require('../cli/compiler/out/patch')
const {default: transformer} = require('lupos/transformer')
const {createLuposMirrorDiagnosticProvider, getMirrorSemanticService} = require('lupos/mirror-provider')


/** Exercise TypeScript's actual watch host, including its path-based source cache. */
function watchProject(t, sources, options = {}) {
	let root = fs.mkdtempSync(path.join(repositoryRoot, '.compiler-watch-'))
	t.after(() => fs.rmSync(root, {recursive: true, force: true}))

	let watchers = new Map()
	let diagnostics = []
	let writes = []
	let pending = new Set()
	let system = {
		...ts.sys,
		getCurrentDirectory: () => root,
		write() {},
		writeFile(fileName) {
			writes.push(path.basename(fileName))
		},
		watchFile(fileName, callback) {
			let key = path.resolve(fileName)
			watchers.set(key, callback)
			return {close: () => watchers.delete(key)}
		},
		watchDirectory: () => ({close() {}}),
		setTimeout(callback, _delay, ...args) {
			let run = () => callback(...args)
			pending.add(run)
			return run
		},
		clearTimeout: run => pending.delete(run),
	}

	let files = Object.keys(sources)
	for (let file of files) {
		fs.writeFileSync(path.join(root, file), sources[file])
	}

	let config = path.join(root, 'tsconfig.json')
	fs.writeFileSync(config, JSON.stringify({
		compilerOptions: {
			module: 'ESNext', moduleResolution: 'Bundler', target: 'ES2024',
			strict: true, types: [], skipLibCheck: true, declaration: true, outDir: 'out',
			...options,
		},
		files,
	}))

	let host = ts.createWatchCompilerHost(config, {watch: true}, system,
		ts.createEmitAndSemanticDiagnosticsBuilderProgram, diagnostic => diagnostics.push(diagnostic), () => {})
	patchHost(host, transformer, true, false, new CompilerDiagnosticModifier(), createLuposMirrorDiagnosticProvider)

	let watch = ts.createWatchProgram(host)
	t.after(() => watch.close())
	assert.deepEqual(diagnostics.map(d => d.messageText), [])

	return {
		diagnostics,
		writes,

		/** Inspect the current revision without triggering a mirror query. */
		get service() {
			return getMirrorSemanticService(watch.getProgram().getProgram())
		},

		/** Look up the files actually checked in each builder. */
		checkedFiles(mirror) {
			let builder = mirror ? this.service.mirrorBuilder : watch.getProgram()
			return [...builder.state.semanticDiagnosticsPerFile.keys()]
				.filter(file => !file.endsWith('.d.ts'))
				.map(file => path.basename(file))
				.sort()
		},

		/** Deliver one save and flush the watch queue before inspecting results. */
		edit(name, text) {
			let file = path.join(root, name)
			fs.writeFileSync(file, text)
			diagnostics.length = writes.length = 0
			watchers.get(file)(file, ts.FileWatcherEventKind.Changed)
			for (let run of pending) {
				pending.delete(run)
				run()
			}
		},

		/** Resolve the document and parsed source from the same revision. */
		context(name) {
			let program = watch.getProgram().getProgram()
			return getMirrorSemanticService(program).getContext(program.getSourceFile(path.join(root, name)))
		},
	}
}


test('noEmitOnError blocks a whole watch batch and retries skipped files after recovery', t => {
	let view = value => "import {html} from 'lupos.html'\nexport const view = html`<img .src=${" + value + "} />`"
	let project = watchProject(t, {
		'view.ts': view('"ok"'),
		'other.ts': 'export const n = 1',
	}, {noEmitOnError: true})

	project.edit('view.ts', view('123'))
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])
	assert.deepEqual(project.writes, [])
	project.edit('other.ts', 'export const n = 2')
	assert.deepEqual(project.writes, [])

	project.edit('view.ts', view('"fixed"'))
	assert.deepEqual(project.diagnostics, [])
	assert.deepEqual(project.writes.sort(), ['other.d.ts', 'other.js', 'view.d.ts', 'view.js'])
})


test('watch structure reuse keeps mirrored expressions in the checked source', t => {
	let view = value => "import {html} from 'lupos.html'\nexport const view = html`<img .src=${" + value + "} />`"
	let project = watchProject(t, {'view.ts': view('"ok"')})

	project.edit('view.ts', view('123'))
	let context = project.context('view.ts')
	assert.equal(context.sourceFile.text, context.document.mirrorText)
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])

	project.edit('view.ts', view('"fixed"'))
	assert.deepEqual(project.diagnostics, [])
})


test('watch checks each source in its own builder and handles adding and removing a template', t => {
	let view = "import {html} from 'lupos.html'\nexport const view = html`<img .src=${'ok'} />`"
	let project = watchProject(t, {
		'view.ts': view,
		'other.ts': 'export const n = 1',
	})

	assert.deepEqual(project.checkedFiles(false), ['other.ts'])
	assert.deepEqual(project.checkedFiles(true), ['view.ts'])

	project.edit('other.ts', view.replace("'ok'", '123'))
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])
	assert.deepEqual(project.checkedFiles(true), ['other.ts', 'view.ts'])

	project.edit('other.ts', 'export const n: number = "bad"')
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])
	assert.match(project.diagnostics[0].file.fileName, /other\.ts$/)
	assert.deepEqual(project.checkedFiles(false), ['other.ts'])
})


test('watch refreshes a transition target when the imported base class changes tag', t => {
	let base = tag => "import {Component} from 'lupos.html'\nexport class Base extends Component { declare static tagName: '" + tag + "' }"
	let project = watchProject(t, {
		'base.ts': base('a'),
		'card.ts': "import {Base} from './base'\nexport class Card extends Base {}",
		'view.ts': [
			"import {html, TransitionBinding} from 'lupos.html'",
			"import {Card} from './card'",
			'export let binding: TransitionBinding<HTMLAnchorElement>',
			'export const view = html`<Card :transition=${null} :ref.binding=${binding} />`',
		].join('\n'),
	})

	project.edit('base.ts', base('img'))
	assert.match(project.context('view.ts').document.mirrorText, /\["img"\]/)
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])

	project.edit('base.ts', base('a'))
	assert.match(project.context('view.ts').document.mirrorText, /\["a"\]/)
	assert.deepEqual(project.diagnostics, [])
})


test('unrelated saves defer the mirror builder until a type query or template change', t => {
	let view = value => "import {html} from 'lupos.html'\nexport const view = html`<img .src=${" + value + "} />`"
	let project = watchProject(t, {
		'view.ts': view('"ok"'),
		'other.ts': 'export const n = 1',
	})

	let first = project.context('view.ts')
	for (let n of [2, 3]) {
		project.edit('other.ts', 'export const n = ' + n)
		assert.deepEqual(project.diagnostics, [])
		assert.equal(project.service.mirrorBuilder, null)
	}

	let next = project.context('view.ts')
	assert.notEqual(next.checker, first.checker)
	assert.equal(next.sourceFile, first.sourceFile)
	let other = path.join(path.dirname(next.sourceFile.fileName), 'other.ts')
	assert.equal(next.program.getSourceFile(other).text, 'export const n = 3')

	project.edit('other.ts', 'export const n = 4')
	assert.equal(project.service.mirrorBuilder, null)
	project.edit('view.ts', view('123'))
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])

	project.edit('other.ts', 'export const n = 5')
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])
	project.edit('view.ts', view('"fixed"'))
	assert.deepEqual(project.diagnostics, [])
})


test('first implementation edit stays local while an exported type change reaches consumers', t => {
	let model = value => 'export class Model { value: number = ' + value + ' }'
	let project = watchProject(t, {
		'model.ts': model(0),
		'view.ts': [
			"import {html} from 'lupos.html'",
			"import {Model} from './model'",
			'export const view = html`<img .width=${new Model().value} />`',
		].join('\n'),
		'index.ts': "export {view} from './view'",
	})

	let original = project.context('view.ts')
	project.edit('model.ts', model(1))
	assert.deepEqual(project.writes.sort(), ['model.d.ts', 'model.js'])
	assert.equal(project.context('view.ts').sourceFile, original.sourceFile)
	assert.deepEqual(project.diagnostics, [])

	project.edit('model.ts', model(2))
	assert.equal(project.service.mirrorBuilder, null)

	project.edit('model.ts', 'export class Model { value = "bad" }')
	assert.ok(project.writes.includes('view.js'))
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])
	assert.match(project.diagnostics[0].file.fileName, /view\.ts$/)

	project.edit('model.ts', model(3))
	assert.deepEqual(project.diagnostics, [])
})
