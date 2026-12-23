const assert = require('node:assert/strict')
const test = require('node:test')
const ts = require('typescript')


const {CompilerDiagnosticModifier, patchHost, patchProgram} = require('../cli/compiler/out/patch')
const core = require('../cli/transformer/out/core')
const {withWatchDependencies} = require('../cli/compiler/out/watch-builder')


test('builder state overrides are isolated and restored even when the host throws', () => {
	let create = ts.BuilderState.create
	let builder = {state: {referencedMap: {}}}
	let failure = new Error('host failed')

	assert.throws(() => withWatchDependencies(ts, builder, {}, () => {
		assert.notEqual(ts.BuilderState.create, create)
		throw failure
	}), failure)
	assert.equal(ts.BuilderState.create, create)

	let unsupported = {versionMajorMinor: 'other', BuilderState: ts.BuilderState}
	withWatchDependencies(unsupported, builder, {}, () => {
		assert.equal(ts.BuilderState.create, create)
	})
})


test('releases the active transformer state after multiple files and failed visits', t => {
	let files = ['a.ts', 'b.ts'].map(name => ts.createSourceFile(name, 'let value = 1', ts.ScriptTarget.ESNext, true))
	let options = {noLib: true, types: []}
	let host = ts.createCompilerHost(options)
	host.getSourceFile = name => files.find(file => file.fileName === name)
	let program = ts.createProgram(files.map(file => file.fileName), options, host)
	let factory = context => core.transformer(context, {
		program: {getProgram: () => program},
		compilerDiagnosticModifier: new CompilerDiagnosticModifier(),
	})

	/** An idle transformer must not own any file, scope tree or program. */
	function checkIdle() {
		assert.equal(core.transformSession, undefined)
		assert.equal(core.transformContext, undefined)
		assert.equal(core.DeclarationScopeTree, undefined)
	}

	let result = ts.transform(files, [factory])
	assert.equal(result.transformed.length, 2)
	checkIdle()
	result.dispose()

	t.mock.method(console, 'warn', () => {})
	t.mock.method(core.Interpolator, 'outputSelf', () => {
		throw new Error('test failure during output')
	})
	assert.throws(() => ts.transform(files[0], [factory]), /test failure during output/)
	checkIdle()
})


test('watch drops removed diagnostics and suppressions, keeping unchanged files and sibling projects', () => {
	let modifier = new CompilerDiagnosticModifier()
	let file = {fileName: 'view.ts'}
	let added = {file, start: 1, code: 6210, messageText: 'Missing condition'}
	let suppressed = {file, start: 2, code: 6133, messageText: 'Unused'}
	let builder = {
		getCompilerOptions: () => ({watch: true}),
		getSourceFile: name => name === file.fileName ? file : undefined,
	}

	modifier.add(file.fileName, [added])
	modifier.delete(file.fileName, [suppressed])
	let sibling = {getCompilerOptions: () => ({}), getSourceFile: () => undefined}
	assert.deepEqual(modifier.modifyDiagnostics(sibling, []), [])
	assert.deepEqual(modifier.modifyDiagnostics(builder, [suppressed]), [added])

	modifier.modifyDiagnostics({...builder, getSourceFile: () => undefined}, [])
	assert.deepEqual(modifier.modifyDiagnostics(builder, [suppressed]), [suppressed])
})


test('failed emit still releases query caches for the current program', () => {
	let program = {}
	let builder = createBuilder(program)
	let released = []
	let transformer = () => {}
	transformer.afterEmit = current => released.push(current)
	builder.emit = () => {
		throw new Error('test failure during emit')
	}

	patchProgram(builder, transformer, false, false, new CompilerDiagnosticModifier())
	assert.throws(() => builder.emit(), /test failure during emit/)
	assert.equal(released.length, 1)
	assert.equal(released[0], program)
})


test('passes the previous program without reading a released builder', () => {
	let firstProgram = {revision: 1}
	let secondProgram = {revision: 2}
	let builders = [createBuilder(firstProgram), createBuilder(secondProgram)]
	let previousPrograms = []
	let forwarded = []
	let host = {
		createProgram(...args) {
			forwarded.push(args)
			return builders.shift()
		},
	}

	patchHost(host, () => {}, false, false, {}, (_program, _compilerHost, previousProgram) => {
		previousPrograms.push(previousProgram)
		return {getSemanticDiagnostics: () => null}
	})

	let compilerHost = {}
	let firstBuilder = host.createProgram(undefined, {}, compilerHost, undefined)
	firstBuilder.getProgram = () => {
		throw new Error('released builder')
	}

	let diagnostics = [{code: 1234}]
	let references = [{path: '../lib'}]
	host.createProgram(undefined, {}, compilerHost, firstBuilder, diagnostics, references)

	assert.deepEqual(previousPrograms, [undefined, firstProgram])
	assert.equal(forwarded[1][4], diagnostics)
	assert.equal(forwarded[1][5], references)
})


function createBuilder(program) {
	return {
		getProgram() {
			return program
		},

		getSemanticDiagnostics() {
			return []
		},

		emit() {
			return {emitSkipped: false, diagnostics: []}
		},

		getCompilerOptions() {
			return {}
		},
	}
}
