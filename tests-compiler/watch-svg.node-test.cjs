const assert = require('node:assert/strict')
const {spawn} = require('node:child_process')
const {once} = require('node:events')
const fs = require('node:fs')
const path = require('node:path')
const test = require('node:test')
const {setTimeout: delay} = require('node:timers/promises')
const {repositoryRoot} = require('./compiler-test-helpers.cjs')
const {watchEmbeddedSVGs} = require('../cli/compiler/out/compiler/watch-svg')


test('SVG cache follows importer replacement and releases the last removed icon', () => {
	let callbacks = new Map()
	let scans = []
	let loads = 0
	let host = {
		watchFile(name, callback) {
			callbacks.set(name, callback)
			return {close: () => callbacks.delete(name)}
		},
	}
	let read = watchEmbeddedSVGs(host, source => {
		scans.push(source.fileName)
		return source.paths
	}, assert.fail, {useCaseSensitiveFileNames: true})

	/** Simulate a revision while preserving the identities of unchanged sources. */
	function update(...sources) {
		let program = {
			getSourceFiles: () => sources,
			getSourceFile: name => sources.find(source => source.fileName === name),
			isSourceFileDefaultLibrary: () => false,
			isSourceFileFromExternalLibrary: () => false,
		}
		host.afterProgramCreate({getProgram: () => program})
	}

	let a = {fileName: 'a.ts', paths: ['icon.svg']}
	let b = {fileName: 'b.ts', paths: ['icon.svg']}
	let load = () => String(++loads)
	update(a, b)
	let changed = callbacks.get('icon.svg')
	assert.equal(read('icon.svg', load), '1')
	update(a, {...b, paths: ['other.svg']})
	assert.equal(callbacks.get('icon.svg'), changed)
	assert.equal(read('icon.svg', load), '1')
	assert.deepEqual(scans, ['a.ts', 'b.ts', 'b.ts'])

	changed()
	assert.equal(read('icon.svg', load), '2')
	update()
	assert.equal(callbacks.size, 0)
	assert.equal(read('icon.svg', load), '3')
})


test('luc -s -w updates imports and re-exports when only an external SVG changes', async t => {
	let root = fs.mkdtempSync(path.join(repositoryRoot, '.compiler-svg-'))
	t.after(() => fs.rmSync(root, {recursive: true, force: true}))
	fs.mkdirSync(path.join(root, 'src'))

	/** Keep the icons outside both rootDir and the TypeScript include pattern. */
	function write(name, text) {
		fs.writeFileSync(path.join(root, name), text)
	}

	/** Read the actual JavaScript produced by the watch compiler. */
	function output(name) {
		return fs.readFileSync(path.join(root, 'out', name + '.js'), 'utf8')
	}

	write('tsconfig.json', JSON.stringify({
		compilerOptions: {
			module: 'ESNext', moduleResolution: 'Bundler', target: 'ES2024',
			rootDir: 'src', outDir: 'out', declaration: true, types: [], skipLibCheck: true,
		},
		include: ['src/**/*.ts'],
	}))
	write('src/svg.d.ts', "declare module '*.svg' { const svg: string; export default svg }")
	write('src/direct.ts', "import icon from '../icon.svg'\nexport {icon}")
	write('src/icons.ts', "export {default as Icon} from '../icon.svg'")
	write('src/other.ts', 'export let other = 1')
	write('icon.svg', '<svg viewBox="0 0 16 16"><circle r="1"/></svg>')
	write('next.svg', '<svg viewBox="0 0 16 16"><rect width="2"/></svg>')

	let child = spawn(process.execPath, [path.join(repositoryRoot, 'cli/bin/luc'), '-e', '-s', '-w'], {cwd: root})
	let closed = once(child, 'close')
	let log = ''
	child.stdout.on('data', chunk => log += chunk)
	child.stderr.on('data', chunk => log += chunk)

	/** Wait for emitted content so a file system notification alone cannot pass the test. */
	async function waitFor(description, ready) {
		let until = Date.now() + 15000
		while (!ready()) {
			assert.ok(child.exitCode === null && Date.now() < until, description + '\n' + log)
			await delay(50)
		}
	}

	try {
		await waitFor('initial build', () => log.includes('Watching for file changes'))
		assert.match(log, /Found 0 errors/)
		assert.match(output('direct'), /<circle/)
		assert.match(output('icons'), /<circle/)
		let other = path.join(root, 'out/other.js')
		let modified = fs.statSync(other).mtimeMs
		let declaration = path.join(root, 'out/direct.d.ts')
		let original = fs.readFileSync(declaration, 'utf8')
		let declared = fs.statSync(declaration).mtimeMs

		write('icon.svg', '<svg viewBox="0 0 16 16"><path d="M1 1"/></svg>')
		await waitFor('shared SVG edit', () => output('direct').includes('<path') && output('icons').includes('<path'))
		assert.equal(fs.statSync(other).mtimeMs, modified)
		assert.equal(fs.statSync(declaration).mtimeMs, declared)

		fs.unlinkSync(declaration)
		write('src/direct.ts', "import icon from '../icon.svg'\nexport {icon}\n// restore declaration")
		await waitFor('missing declaration', () => fs.existsSync(declaration) && fs.readFileSync(declaration, 'utf8') === original)

		write('src/icons.ts', "export {default as Icon} from '../next.svg'")
		await waitFor('changed re-export', () => output('icons').includes('<rect'))
		write('next.svg', '<svg viewBox="0 0 16 16"><ellipse rx="3"/></svg>')
		await waitFor('new SVG edit', () => output('icons').includes('<ellipse'))
		assert.match(output('direct'), /<path/)

		let icons = path.join(root, 'out/icons.js')
		let lastEdit = fs.statSync(icons).mtimeMs
		fs.unlinkSync(path.join(root, 'icon.svg'))
		await waitFor('missing SVG diagnostic', () => log.includes('Failed to embed "../icon.svg"'))
		write('icon.svg', '<svg viewBox="0 0 16 16"><polygon points="1,2 3,4 5,6"/></svg>')
		await waitFor('restored icon', () => output('direct').includes('<polygon'))
		assert.equal(fs.statSync(icons).mtimeMs, lastEdit)
	}
	finally {
		child.kill()
		await closed
	}
})
