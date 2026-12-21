const assert = require('node:assert/strict')
const fs = require('node:fs')
const {pathToFileURL} = require('node:url')
const path = require('node:path')
const {spawnSync} = require('node:child_process')

const repositoryRoot = path.resolve(__dirname, '..')
const compilerPath = path.join(repositoryRoot, 'cli', 'bin', 'luc')

function compile(projectDirectory, args = []) {
	let result = spawnSync(process.execPath, [compilerPath, ...args], {
		cwd: projectDirectory,
		encoding: 'utf8',
	})

	return {
		status: result.status,
		output: result.stdout + result.stderr,
	}
}


/** Build an isolated tracking fixture and run it with the real dependency tracker. */
async function compileTracking(t, name) {
	let directory = fs.mkdtempSync(path.join(repositoryRoot, '.compiler-tracking-'))
	t.after(() => fs.rmSync(directory, {recursive: true, force: true}))
	fs.copyFileSync(path.join(repositoryRoot, 'tests/src/lupos/tracking', name + '.ts'), path.join(directory, 'src.ts'))
	fs.writeFileSync(path.join(directory, 'tsconfig.json'), JSON.stringify({
		compilerOptions: {
			module: 'ESNext', moduleResolution: 'Bundler', target: 'ES2024',
			strict: true, skipLibCheck: true, outDir: 'out',
		},
		include: ['src.ts'],
	}))

	let result = compile(directory)
	assert.equal(result.status, 0, result.output)
	let file = path.join(directory, 'out/src.js')

	// The development tracker schedules its cycle checks on the next frame.
	let frame = globalThis.requestAnimationFrame
	globalThis.requestAnimationFrame = callback => setTimeout(() => callback(performance.now()), 0)
	t.after(() => {
		if (frame) {
			globalThis.requestAnimationFrame = frame
		}
		else {
			delete globalThis.requestAnimationFrame
		}
	})

	return import(pathToFileURL(file).href)
}

/** Compile one fixture in isolation so its consumer resolves only the emitted declarations. */
function compileEntry(root, name, source, options) {
	fs.writeFileSync(path.join(root, name + '.ts'), source)
	fs.writeFileSync(path.join(root, 'tsconfig.json'), JSON.stringify({
		compilerOptions: {
			target: 'ES2024', module: 'ESNext', moduleResolution: 'Bundler',
			strict: true, skipLibCheck: true, ...options,
		},
		files: [name + '.ts'],
	}))

	let result = compile(root)
	assert.equal(result.status, 0, result.output)
}


module.exports = {repositoryRoot, compile, compileEntry, compileTracking}
