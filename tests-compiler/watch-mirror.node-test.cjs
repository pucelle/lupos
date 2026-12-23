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
		writeFile(fileName, text, bom) {
			writes.push(path.basename(fileName))
			ts.sys.writeFile(fileName, text, bom)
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

	/** A fresh builder at the same path preserves package identity and hydration hashes. */
	function start(sys, errors) {
		let host = ts.createWatchCompilerHost(config, {watch: true}, sys,
			ts.createEmitAndSemanticDiagnosticsBuilderProgram, diagnostic => errors.push(diagnostic), () => {})
		patchHost(host, transformer, true, false, new CompilerDiagnosticModifier(), createLuposMirrorDiagnosticProvider, undefined, sys)
		return ts.createWatchProgram(host)
	}

	let watch = start(system, diagnostics)
	t.after(() => watch.close())
	assert.deepEqual(diagnostics.map(d => d.messageText), [])

	return {
		root,
		diagnostics,
		writes,

		/** Compare every output byte and the reported source spans without replacing the watch outputs. */
		compareClean() {
			let errors = []
			let outputs = new Map()
			let clean = start({
				...system,
				watchFile: () => ({close() {}}),
				writeFile: (name, text) => outputs.set(path.basename(name), text),
			}, errors)
			clean.close()

			let describe = d => [d.file?.fileName, d.start, d.length, d.code, d.category,
				ts.flattenDiagnosticMessageText(d.messageText, '\n')]
			assert.deepEqual(diagnostics.map(describe), errors.map(describe))
			let out = path.join(root, 'out')
			assert.deepEqual(fs.readdirSync(out).sort(), [...outputs.keys()].sort())
			for (let [name, text] of outputs) {
				assert.equal(fs.readFileSync(path.join(out, name), 'utf8'), text, name)
			}
		},

		/** Inspect the current revision without triggering a mirror query. */
		get service() {
			return getMirrorSemanticService(watch.getProgram().getProgram())
		},

		/** Compare the dependency graph and mutable signatures across saves. */
		get state() {
			return watch.getProgram().state
		},

		/** Re-emit the current revision as the SVG watcher does. */
		emit(name) {
			let builder = watch.getProgram()
			return builder.emit(builder.getSourceFile(path.join(root, name)))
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


test('emit releases mirror query indexes and later queries rebuild them with the same checker', t => {
	let project = watchProject(t, {
		'view.ts': [
			"import {html} from 'lupos.html'",
			'declare const value: string | number',
			'export const view = html`<lu:if ${typeof value === "string"}>${value}</lu:if>`',
		].join('\n'),
	})

	let service = project.service
	let context = project.context('view.ts')
	let source = service.program.getSourceFile(context.sourceFile.fileName)
	let template = source.statements[2].declarationList.declarations[0].initializer.template
	let value = template.templateSpans[1].expression

	for (let i = 0; i < 2; i++) {
		let resolved = service.getType(value)
		assert.equal(resolved.checker, context.checker)
		assert.equal(resolved.checker.typeToString(resolved.type), 'string')
		assert.ok(context.nodes?.size)
		assert.ok(context.copies?.length)

		assert.deepEqual(project.emit('view.ts').diagnostics, [])
		assert.equal(project.context('view.ts'), context)
		assert.equal(context.nodes, null)
		assert.equal(context.copies, undefined)
		assert.equal(service.resolutions.has(value), false)
	}
})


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
	for (let n of [2, 3, 4, 5]) {
		project.edit('other.ts', 'export const n = ' + n)
		assert.deepEqual(project.diagnostics, [])
		assert.equal(project.service.mirrorBuilder, null)
		assert.equal(!!project.service.deferredBuilder.state.program, n < 4)
	}

	let next = project.context('view.ts')
	assert.notEqual(next.checker, first.checker)
	assert.equal(next.sourceFile, first.sourceFile)
	let other = path.join(path.dirname(next.sourceFile.fileName), 'other.ts')
	assert.equal(next.program.getSourceFile(other).text, 'export const n = 5')
	assert.equal(first.program.getSourceFile(other).text, 'export const n = 1')

	project.edit('other.ts', 'export const n = 6')
	assert.equal(project.service.mirrorBuilder, null)
	assert.ok(project.service.deferredBuilder.state.program)
	project.edit('view.ts', view('123'))
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])

	project.edit('other.ts', 'export const n = 7')
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])
	project.edit('view.ts', view('"fixed"'))
	assert.deepEqual(project.diagnostics, [])
})


test('compact mirror state invalidates changed imports while preserving unaffected diagnostics', t => {
	let project = watchProject(t, {
		'other.ts': 'export const n = 0',
		'model.ts': 'export let width: number = 1',
		'index.ts': "export {width} from './model'",
		'view.ts': [
			"import {html} from 'lupos.html'",
			"import {width} from './index'",
			'export const view = html`<img .width=${width} />`',
		].join('\n'),
		'stable.ts': "import {html} from 'lupos.html'\nexport const stable = html`<img .width=${3} />`",
	})

	let stable = project.context('stable.ts')
	for (let n of [1, 2, 3]) {
		project.edit('other.ts', 'export const n = ' + n)
	}

	let snapshot = project.service.deferredBuilder
	assert.equal(snapshot.state.program, undefined)
	assert.ok(snapshot.state.semanticDiagnosticsPerFile.size)
	assert.equal(snapshot.sources.size, 2)

	project.edit('model.ts', 'export let width: string = "bad"')
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])
	assert.match(project.diagnostics[0].file.fileName, /view\.ts$/)
	assert.equal(project.context('stable.ts').sourceFile, stable.sourceFile)
	assert.notEqual(project.context('stable.ts').checker, stable.checker)

	project.edit('model.ts', 'export let width: number = 2')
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


test('typed literal edits reuse signatures while inferred literals and other changes invalidate consumers', t => {
	let model = (id, label, tag) => [
		"import {html} from 'lupos.html'",
		'export class Model {',
		'  id: number = ' + id,
		'  label: string = "' + label + '"',
		'  readonly tag = "' + tag + '"',
		'  render() { return html`<img .width=${this.id} />` }',
		'}',
	].join('\n')
	let project = watchProject(t, {
		'model.ts': model(9, 'first', 'a'),
		'consumer.ts': "import {Model} from './model'\nexport const tag: 'a' = new Model().tag",
	})

	let native = project.state
	let mirror = project.service.mirrorBuilder.state
	let create = ts.BuilderState.create
	let updates = t.mock.method(ts.BuilderState, 'updateSignatureOfFile')
	project.edit('model.ts', model(10, 'first', 'a'))
	assert.equal(ts.BuilderState.create, create)
	assert.equal(project.state.referencedMap, native.referencedMap)
	assert.equal(project.service.mirrorBuilder.state.referencedMap, mirror.referencedMap)
	assert.notEqual(native.referencedMap, mirror.referencedMap)
	for (let [name, info] of native.fileInfos) {
		assert.notEqual(project.state.fileInfos.get(name), info)
	}
	assert.equal(updates.mock.callCount(), 2)
	assert.deepEqual(project.writes.sort(), ['model.d.ts', 'model.js'])
	assert.deepEqual(project.diagnostics, [])

	project.edit('model.ts', model(10, 'second', 'a'))
	assert.equal(updates.mock.callCount(), 4)
	assert.deepEqual(project.diagnostics, [])

	project.edit('model.ts', model(10, 'second', 'b'))
	assert.notEqual(project.state.referencedMap, native.referencedMap)
	assert.notEqual(project.service.mirrorBuilder.state.referencedMap, mirror.referencedMap)
	assert.equal(updates.mock.callCount(), 4)
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])
	assert.match(project.diagnostics[0].file.fileName, /consumer\.ts$/)

	project.edit('model.ts', model(11, 'third', 'a'))
	assert.equal(updates.mock.callCount(), 4)
	assert.deepEqual(project.diagnostics, [])
})


test('watch dependency reuse stops at changed imports and ambient declarations', t => {
	let model = name => "import {value} from './" + name + "'\nexport class Model { id: number = 0 }\nexport {value}"
	let project = watchProject(t, {
		'model.ts': model('first'),
		'first.ts': 'export const value = 0',
		'second.ts': 'export const value = "second"',
		'consumer.ts': "import {value} from './model'\nexport let count: Count = value",
		'global.d.ts': 'type Count = number',
	})

	let state = project.state
	project.edit('model.ts', model('second'))
	assert.notEqual(project.state.referencedMap, state.referencedMap)
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])

	state = project.state
	project.edit('global.d.ts', 'type Count = string')
	assert.notEqual(project.state.referencedMap, state.referencedMap)
	assert.deepEqual(project.diagnostics, [])
})


test('typed edits skip unchanged declarations and restore missing or modified metadata', t => {
	let model = (id, marker = '@untracked') => [
		"import {Component} from 'lupos.html'",
		"import {untracked} from 'lupos'",
		'export class View extends Component {',
		'  ' + marker,
		'  id: number = ' + id,
		'}',
	].join('\n')
	let project = watchProject(t, {'view.ts': model(0)})
	let file = path.join(project.root, 'out/view.d.ts')
	let initial = fs.readFileSync(file, 'utf8')
	assert.match(initial, /HydrationHash/)
	assert.match(initial, /@untracked/)

	project.edit('view.ts', model(1))
	project.edit('view.ts', model(2))
	assert.deepEqual(project.writes, ['view.js'])
	assert.equal(fs.readFileSync(file, 'utf8'), initial)

	fs.writeFileSync(file, initial.replace('id:', 'xx:'))
	project.edit('view.ts', model(3))
	assert.equal(fs.readFileSync(file, 'utf8'), initial)
	fs.unlinkSync(file)
	project.edit('view.ts', model(4))
	assert.equal(fs.readFileSync(file, 'utf8'), initial)

	fs.writeFileSync(path.join(project.root, 'package.json'), '{"name":"new-package"}')
	project.edit('view.ts', model(5))
	assert.notEqual(fs.readFileSync(file, 'utf8'), initial)
	project.edit('view.ts', model(6, ''))
	assert.doesNotMatch(fs.readFileSync(file, 'utf8'), /@untracked/)
	assert.deepEqual(project.diagnostics, [])
})


test('watch emits fresh declaration maps even for typed literals', t => {
	let model = id => 'export class Model { id: number = ' + id + '; value = 1 }'
	let project = watchProject(t, {'model.ts': model(8)}, {declarationMap: true})
	project.edit('model.ts', model(9))
	project.edit('model.ts', model(10))
	assert.ok(project.writes.includes('model.d.ts.map'))
})


test('public component edits and undo match clean output through a private template', t => {
	let card = (extra, type = 'number') => [
		"import {Component} from 'lupos.html'",
		"import {untracked} from 'lupos'",
		'export class Card extends Component {',
		'  @untracked value!: ' + type,
		extra,
		'}',
	].join('\n')
	let project = watchProject(t, {
		'card.ts': card(''),
		'view.ts': [
			"import {html, Component} from 'lupos.html'",
			"import {Card} from './card'",
			'export class View extends Component {',
			'  private renderCard() { return html`<Card .value=${1} />` }',
			'  protected override render() { return this.renderCard() }',
			'}',
		].join('\n'),
		'page.ts': "import {View} from './view'\nexport class Page extends View {}",
		'screen.ts': [
			"import {html} from 'lupos.html'",
			"import {Page} from './page'",
			'export const screen = html`<Page />`',
		].join('\n'),
		'other.ts': 'export const unrelated = 1',
	})

	// The mirror queue will also contain this unrelated edit when it next runs.
	project.edit('other.ts', 'export const unrelated = 2')
	assert.equal(project.service.mirrorBuilder, null)

	let extra = '  public testCounter = 0'
	project.edit('card.ts', card(extra))
	assert.deepEqual(project.diagnostics, [])
	assert.ok(!project.writes.includes('page.d.ts'))
	assert.ok(project.writes.includes('view.d.ts'))
	let reused = state => [...state.semanticDiagnosticsFromOldState].map(file => path.basename(file))
	assert.ok(reused(project.state).includes('page.ts'))
	assert.ok(reused(project.service.mirrorBuilder.state).includes('screen.ts'))
	assert.ok(!reused(project.service.mirrorBuilder.state).includes('view.ts'))
	let expected = [[path.join(project.root, 'view.ts'), path.join(project.root, 'card.ts')]]
	let observed = () => [...project.service.privateTemplateImports].map(pair => pair.map(name => path.normalize(name)))
	assert.deepEqual(observed(), expected)
	let declaration = fs.readFileSync(path.join(project.root, 'out/card.d.ts'), 'utf8')
	assert.match(declaration, /testCounter: number/)
	assert.match(declaration, /@untracked/)
	assert.match(declaration, /HydrationHash/)
	project.compareClean()

	project.edit('card.ts', card(extra, 'string'))
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])
	assert.ok(project.writes.includes('page.d.ts'))
	assert.ok(!reused(project.state).includes('page.ts'))
	assert.ok(!reused(project.service.mirrorBuilder.state).includes('screen.ts'))
	assert.deepEqual(observed(), [])
	assert.match(project.diagnostics[0].file.fileName, /view\.ts$/)
	project.compareClean()

	project.edit('card.ts', card(''))
	assert.deepEqual(project.diagnostics, [])
	assert.deepEqual(observed(), expected)
	project.compareClean()

	let page = path.join(project.root, 'out/page.d.ts')
	let initial = fs.readFileSync(page, 'utf8')
	fs.unlinkSync(page)
	project.edit('card.ts', card(extra))
	assert.equal(fs.readFileSync(page, 'utf8'), initial)

	fs.writeFileSync(page, initial.replace('Page', 'Fake'))
	project.edit('card.ts', card(''))
	assert.equal(fs.readFileSync(page, 'utf8'), initial)

	fs.writeFileSync(path.join(project.root, 'package.json'), '{"name":"after-rename"}')
	project.edit('card.ts', card(extra))
	assert.notEqual(fs.readFileSync(page, 'utf8'), initial)
})


test('private tag observations exclude other public, ambiguous and non-template uses', t => {
	let card = "import {Component} from 'lupos.html'\nexport class Card extends Component { value = 1 }"
	let sources = {'card.ts': card}
	let cases = {
		private: '',
		property: 'card!: Card',
		inferred: 'create() { return new Card() }',
		type: 'card!: typeof Card',
		alias: 'card!: import("./card").Card',
		public: 'render() { return html`<Card />` }',
		comment: 'description = html`<!-- <Card /> -->`',
	}

	for (let [name, member] of Object.entries(cases)) {
		sources[name + '.ts'] = [
			"import {html} from 'lupos.html'",
			"import {Card} from './card'",
			'export class View {',
			'  private renderCard() { return html`<Card .value=${1}></Card>` }',
			'  ' + member,
			'}',
		].join('\n')
	}

	sources['barrel.ts'] = sources['private.ts'] + "\nexport * from './card'"
	sources['consumer.ts'] = "import {Card} from './barrel'\nimport {View} from './private'\nexport type Both = [Card, View]"
	sources['renamed.ts'] = sources['private.ts']
		.replace('{Card}', '{Card as Tile}')
		.replace('<Card', '<Tile')
		.replace('</Card', '</Tile')
	let project = watchProject(t, sources)
	let observed = () => [...project.service.privateTemplateImports.keys()].map(name => path.basename(name))
	assert.deepEqual(observed(), [])
	project.edit('card.ts', card.replace('value = 1', 'value = 1; public testCounter = 0'))
	assert.deepEqual(project.diagnostics, [])
	assert.deepEqual(observed(), ['private.ts'])
	assert.ok(project.writes.includes('consumer.d.ts'))
	project.compareClean()

	project.edit('card.ts', card.replace('value = 1', 'value = 2; public testCounter = 0'))
	assert.deepEqual(observed(), [])
})


test('public fields reach inherited, inferred and generic types through a cyclic barrel', t => {
	let model = 'export class Model { value = 1 }'
	let project = watchProject(t, {
		'model.ts': model,
		'api.ts': [
			"import {Model} from './model'",
			"export * from './index'",
			'export class Derived extends Model {}',
			'export class Box { item!: Model }',
			'export function make() { return new Model() }',
			'export type Keys<T = Model> = keyof T',
		].join('\n'),
		'index.ts': "export * from './api'",
		'consumer.ts': [
			"import {Box, Derived, Keys, make} from './index'",
			'export let a: "value" = null! as keyof Derived',
			'export let b: "value" = null! as keyof Box["item"]',
			'export let c: "value" = null! as keyof ReturnType<typeof make>',
			'export let d: "value" = null! as Keys',
		].join('\n'),
	}, {declarationMap: true})

	project.edit('model.ts', 'export class Model { value = 1; public testCounter = 0 }')
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322, 2322, 2322, 2322])
	assert.match(project.diagnostics[0].file.fileName, /consumer\.ts$/)
	project.compareClean()

	project.edit('model.ts', model)
	assert.deepEqual(project.diagnostics, [])
	project.compareClean()
})


test('indirect template errors survive a private dependency edit and clear on repair', t => {
	let card = "import {Component} from 'lupos.html'\nexport class Card extends Component {}"
	let screen = value => [
		"import {html} from 'lupos.html'",
		"import {View} from './view'",
		'export const page = html`<View .width=${' + value + '} />`',
	].join('\n')
	let project = watchProject(t, {
		'card.ts': card,
		'view.ts': [
			"import {Component, html} from 'lupos.html'",
			"import {Card} from './card'",
			'export class View extends Component {',
			'  width = 0',
			'  private content() { return html`<Card />` }',
			'}',
		].join('\n'),
		'screen.ts': screen('1'),
	})

	project.edit('screen.ts', screen('"bad"'))
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])
	project.edit('card.ts', card.replace('{}', '{ public testCounter = 0 }'))
	assert.deepEqual(project.diagnostics.map(d => d.code), [2322])
	project.compareClean()

	project.edit('screen.ts', screen('2'))
	assert.deepEqual(project.diagnostics, [])
	project.compareClean()
})
