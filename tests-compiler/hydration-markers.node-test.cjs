const assert = require('node:assert/strict')
const path = require('node:path')
const test = require('node:test')
const ts = require('typescript')
const {getMirrorSemanticService} = require('lupos/mirror-provider')
const transform = require('lupos/transformer').default
const {TransformSession} = require('../cli/transformer/out/core')
const {HTMLRoot} = require('../cli/transformer/out/lupos-ts-module')


/** Keep the fixture program small and let the transformer resolve the tag from its import. */
const OPTIONS = {
	module: ts.ModuleKind.ESNext,
	moduleResolution: ts.ModuleResolutionKind.Bundler,
	target: ts.ScriptTarget.ES2024,
	noLib: true,
	noResolve: true,
	strict: true,
	types: [],
}


/** Control tags reserve their IDs in source order, before parsing any content slots. */
test('only an emitting session supplies hydration markers', () => {
	let file = ts.createSourceFile('view.ts', '', ts.ScriptTarget.ES2024)
	let first = new TransformSession(file)
	let second = new TransformSession(file)
	let text = '<lu:if><lu:portal /><lu:if /></lu:if>'
	let outer = HTMLRoot.fromString(text, first.nextMarkerId).firstChild
	let parsed = HTMLRoot.fromString(text).firstChild

	assert.equal(parsed.markerId, null)
	assert.equal(parsed.lastChild.markerId, null)
	assert.equal(outer.firstChild.markerId, null)
	assert.match(outer.markerId, /^[\w-]{4}$/)
	assert.notEqual(outer.markerId, outer.lastChild.markerId)
	assert.equal(outer.markerId, second.nextMarkerId())
	assert.equal(outer.lastChild.markerId, second.nextMarkerId())
})


test('cold, repeated and preinitialized emits agree across file order and watch revisions', async () => {
	let {emit} = await import('../scripts/transformer-workloads.mjs')
	let files = ['template-values', 'flow-control/if', 'slots/content', 'flow-control/svg'].map(name =>
		path.resolve(__dirname, '../tests/src/template', name + '.ts').replaceAll('\\', '/')
	)
	let host = ts.createCompilerHost(OPTIONS)

	/** Compare the full generated module, including both HTML strings and locator calls. */
	function compile(program) {
		let output = new Map()
		emit(program, transform, undefined, (name, code) => {
			output.set(name, code)
		})
		return output
	}

	// The first type query in template-values used to consume the other files' marker positions.
	let program = ts.createProgram(files, OPTIONS, host)
	let cold = compile(program)
	assert.equal(cold.size, files.length)
	let view = cold.get(files[0].replace(/\.ts$/, '.js'))
	let marker = view.match(/getMarker\("([\w-]{4})"\)/)[1]
	assert.ok(view.includes('<!--' + marker + '-->'))
	assert.ok(view.includes('getNodes("' + marker + '")'))
	assert.deepEqual(compile(program), cold)

	let reversed = ts.createProgram([...files].reverse(), OPTIONS, host)
	assert.deepEqual(compile(reversed), cold)

	let prepared = ts.createProgram(files, OPTIONS, host)
	let service = getMirrorSemanticService(prepared, host)
	assert.ok(service.getContext(prepared.getSourceFile(files[0])))
	assert.deepEqual(compile(prepared), cold)

	let single = ts.createProgram([files[0]], OPTIONS, host)
	assert.equal(compile(single).get(files[0].replace(/\.ts$/, '.js')), view)
	let next = ts.createProgram(files, OPTIONS, host, single)
	getMirrorSemanticService(next, host, single)
	assert.deepEqual(compile(next), cold)
})
