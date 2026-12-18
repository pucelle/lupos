import {Window} from 'happy-dom'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {pathToFileURL} from 'node:url'
import ts from 'typescript'
import transform from 'lupos/transformer'


// Run from the lupos root after building the CLI, web and sibling packages.
const require = createRequire(import.meta.url)
const {CompilerDiagnosticModifier} = require('../cli/compiler/out/patch')
const COUNT = 16
const INSTANCES = 200
const window = new Window()
for (let key of ['document', 'window', 'Node', 'NodeFilter', 'HTMLElement', 'Element', 'HTMLTemplateElement', 'DOMParser', 'SVGElement', 'MutationObserver', 'Document', 'CSS']) {
	globalThis[key] = window[key]
}


/** Compile the same sites for both runtimes, keeping compilation outside the measurements. */
async function compile() {
	let file = resolve('template-benchmark.ts').replaceAll('\\', '/')
	let events = '@click=${this.hit} @mousedown=${this.hit} @mouseup=${this.hit}'
	let buttons = []
	let rects = []
	for (let i = 0; i < COUNT; i++) {
		let value = i === 0 ? '${this.size}' : '${this.rest}'
		buttons.push('<button title=${"item"} .tabIndex=' + value + ' ' + events + '>item ${"label"}</button>')
		rects.push('<Rect .width=' + value + ' .height=' + value + ' ' + events + ' />')
	}

	let source = [
		"import {html} from 'lupos.html'",
		"import {paint, Rect} from 'lupos.paint'",
		'export class View {',
		' size = 20',
		' rest = 30',
		' hit() {}',
		' html() {return html`' + buttons.join('') + '`}',
		' paint() {return paint`' + rects.join('') + '`}',
		'}',
	].join('\n')

	let options = {
		module: ts.ModuleKind.ESNext,
		moduleResolution: ts.ModuleResolutionKind.Bundler,
		target: ts.ScriptTarget.ES2024,
		strict: true,
		skipLibCheck: true,
		removeComments: true,
		paths: {'lupos.paint': [resolve('../lupos.paint/out/index.d.ts')]},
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
	program.emit(program.getSourceFile(file), (_, js) => output = js, undefined, false, {
		before: [context => transform(context, extras)],
	})

	output = output.replace(/from ["'](lupos(?:\.html|\.paint)?)["']/g, (_, name) => {
		let url = name === 'lupos.paint' ? pathToFileURL(resolve('../lupos.paint/out/index.js')).href : import.meta.resolve(name)
		return 'from "' + url + '"'
	})
	return import('data:text/javascript;base64,' + Buffer.from(output).toString('base64'))
}


/** Median microseconds per 16-node detached template across seven batches. */
function measure(fn, iterations) {
	let samples = []
	for (let batch = 0; batch < 8; batch++) {
		let start = performance.now()
		for (let i = 0; i < iterations; i++) {
			fn()
		}
		if (batch) {
			samples.push((performance.now() - start) * 1000 / iterations)
		}
	}

	return +samples.sort((a, b) => a - b)[3].toFixed(3)
}


/** Include result construction and initial application, excluding scene or document insertion. */
function benchmark(view, type) {
	let render = () => view[type]()
	let create = () => {
		let result = render()
		let template = result.maker.make(view)
		template.update(result.values)
		return template
	}

	let template = create()
	let update = () => template.update(render().values)
	let createUs = measure(create, 200)
	let stableUs = measure(update, 10000)
	let changedUs = measure(() => {
		view.size = view.size === 20 ? 21 : 20
		update()
	}, 10000)

	global.gc()
	let before = process.memoryUsage().heapUsed
	let retained = Array.from({length: INSTANCES}, create)
	global.gc()
	let retainedKiB = (process.memoryUsage().heapUsed - before) / 1024 / retained.length
	console.log({type, inputs: render().values.length, createUs, stableUs, changedUs, retainedKiB: +retainedKiB.toFixed(2)})
	for (let item of retained) {
		item.dispose?.()
	}
}


let {View} = await compile()
for (let type of ['html', 'paint']) {
	benchmark(new View(), type)
}
