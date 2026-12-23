import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {setImmediate} from 'node:timers/promises'
import ts from 'typescript'
import transform from 'lupos/transformer'


const require = createRequire(import.meta.url)
const {executeCommandLine} = require('../cli/compiler/out/compiler')
const {createLuposMirrorDiagnosticProvider, getMirrorSemanticService} = require('lupos/mirror-provider')
const globals = require('../cli/transformer/out/core/global')
const MIB = 1024 * 1024


/** Run the real watch pipeline with virtual saves, output files and debounce timers. */
export function createWatchWorkload(project, collect, watchMemory = false) {
	let root = resolve(project).replaceAll('\\', '/')
	let args = ['-e', '-s', '-w']
	if (watchMemory) {
		args.push('--watch-memory')
	}

	let virtual = createSystem(root)
	let native = []
	let mirrors = []
	let deleted = []
	let modifier

	/** Retain only weak references so a sample cannot keep an earlier revision alive. */
	function provider(program, ...args) {
		native.push(new WeakRef(program))
		return createLuposMirrorDiagnosticProvider(program, ...args)
	}

	/** Inspect both diagnostic maps without extending the watch host's lifetime. */
	let transformer = Object.assign((context, extras) => {
		modifier ??= new WeakRef(extras.compilerDiagnosticModifier)
		return transform(context, extras)
	}, transform)

	/** Check the current graph before yielding, so all strong locals leave scope before GC. */
	function inspect(file, text, expected) {
		let program = native.at(-1).deref()
		let source = program.getSourceFile(file)
		assert.ok(source?.text === text, 'Watch did not load the requested revision of ' + file)
		if (expected) {
			deleted.push(new WeakRef(source))
		}

		let service = getMirrorSemanticService(program)
		if (service.mirrorBuilder) {
			mirrors.push(new WeakRef(service.mirrorBuilder.getProgram()))
		}

		assert.equal(service.indexedContexts.size, 0, 'Temporary mirror indexes survived emit')
		assert.ok(!globals.transformContext && !globals.transformSession && !globals.DeclarationScopeTree,
			'Transformer globals retained the last source')

		let diagnostics = modifier.deref()
		for (let cache of [diagnostics.added, diagnostics.deleted]) {
			for (let name of cache.keys()) {
				assert.ok(program.getSourceFile(name), 'Stale diagnostics for ' + name)
			}
		}
	}

	/** Time only compilation. Validate events and diagnostics before collecting heap samples. */
	async function measure(stage, file, text, expected) {
		let before = native.length
		let start = performance.now()
		if (before === 0) {
			executeCommandLine(virtual.system, args, transformer, provider)
		}
		else {
			virtual.edit(file, text)
		}

		let ms = performance.now() - start
		assert.deepEqual(virtual.errors.map(error => error.code), expected ? [expected] : [],
			stage + '\n' + virtual.errors.map(error => error.message).join('\n'))
		virtual.errors.length = 0
		assert.equal(native.length, before + 1, 'Expected one watch revision for ' + stage)
		if (collect) {
			inspect(file, text, expected)
		}

		// WeakRef targets stay alive until the end of the current job.
		await setImmediate()
		let row = {stage, ms, ...memory()}
		if (collect) {
			global.gc()
			global.gc()
			row.retainedMiB = memory().heapMiB
			row.programs = live(native)
			row.mirrors = live(mirrors)
			row.deleted = live(deleted)
			assert.equal(row.programs, 1, stage + ' retained an obsolete native program')
			assert.ok(row.mirrors <= 1, stage + ' retained obsolete mirror programs')
			if (text === undefined) {
				assert.equal(row.deleted, 0, stage + ' retained a deleted source')
			}
		}

		return row
	}

	return {root, measure, outputs: virtual.outputs}
}


/** Resolve real dependencies normally and isolate all source edits and compiler writes. */
function createSystem(root) {
	let files = new Map()
	let directories = new Map()
	let overlays = new Map()
	let outputs = new Map()
	let timers = new Set()
	let errors = []
	let outputRoot = key(root + '/out') + '/'

	/** Watch callbacks can arrive with different path separators and casing. */
	function key(file) {
		let name = resolve(root, file).replaceAll('\\', '/')
		return ts.sys.useCaseSensitiveFileNames ? name : name.toLowerCase()
	}

	/** Multiple subscriptions to the same file can be closed independently. */
	function watch(map, file, callback) {
		let name = key(file)
		let callbacks = map.get(name) ?? new Set()
		map.set(name, callbacks)
		callbacks.add(callback)
		return {
			close() {
				callbacks.delete(callback)
				if (!callbacks.size) {
					map.delete(name)
				}
			},
		}
	}

	let system = {
		...ts.sys,
		getCurrentDirectory: () => root,
		writeOutputIsTTY: () => false,
		clearScreen() {},
		createDirectory() {},
		exit: code => assert.fail('Compiler exited with ' + code),
		write(message) {
			let match = /error TS(\d+)/.exec(message)
			if (match) {
				errors.push({code: Number(match[1]), message})
			}
		},
		writeFile: (file, text) => outputs.set(file, text),
		getFileSize: file => outputs.has(file) ? Buffer.byteLength(outputs.get(file)) : ts.sys.getFileSize(file),
		readFile(file, encoding) {
			if (key(file).startsWith(outputRoot)) {
				return outputs.get(file)
			}

			return overlays.get(key(file))?.text ?? ts.sys.readFile(file, encoding)
		},
		fileExists: file => outputs.has(file) || overlays.has(key(file)) || ts.sys.fileExists(file),
		readDirectory(directory, ...args) {
			let names = ts.sys.readDirectory(directory, ...args)
			if (key(directory) === key(root)) {
				for (let entry of overlays.values()) {
					if (entry.created) {
						names.push(entry.file)
					}
				}
			}

			return names
		},
		watchFile: (file, callback) => watch(files, file, callback),
		watchDirectory: (file, callback) => watch(directories, file, callback),
		setTimeout(callback, _delay, ...args) {
			let run = () => callback(...args)
			timers.add(run)
			return run
		},
		clearTimeout: timer => timers.delete(timer),
	}

	/** Deliver one save or deletion and run queued TypeScript callbacks without wall-clock waits. */
	function edit(file, text) {
		let name = key(file)
		let prior = overlays.get(name)
		let kind = ts.FileWatcherEventKind
		let event = kind.Changed
		if (text === undefined) {
			assert.ok(prior?.created, 'Can only remove a virtual source')
			overlays.delete(name)
			event = kind.Deleted
		}
		else {
			let created = prior?.created ?? !ts.sys.fileExists(file)
			overlays.set(name, {file, text, created})
			if (!prior && created) {
				event = kind.Created
			}
		}

		for (let callback of [...files.get(name) ?? []]) {
			callback(file, event)
		}
		if (event !== kind.Changed) {
			for (let [directory, callbacks] of directories) {
				if (name.startsWith(directory + '/')) {
					for (let callback of [...callbacks]) {
						callback(file)
					}
				}
			}
		}

		for (let round = 0; timers.size; round++) {
			assert.ok(round < 20, 'Watch queue failed to settle')
			for (let run of [...timers]) {
				if (timers.delete(run)) {
					run()
				}
			}
		}
	}

	return {system, edit, outputs, errors}
}


/** Count distinct objects still reachable after collection. */
function live(references) {
	return new Set(references.map(ref => ref.deref()).filter(Boolean)).size
}


/** Record process high-water RSS alongside current V8 heap usage. */
function memory() {
	let {heapUsed, rss} = process.memoryUsage()
	return {heapMiB: heapUsed / MIB, rssMiB: rss / MIB, peakMiB: process.resourceUsage().maxRSS / 1024}
}


/** Hash paths and contents outside timed sections for comparison with earlier WoW runs. */
export function outputHash(outputs) {
	let hash = createHash('sha256')
	for (let [name, text] of [...outputs].sort(([a], [b]) => a.localeCompare(b))) {
		hash.update(name).update(text)
	}

	return hash.digest('hex').slice(0, 12)
}
