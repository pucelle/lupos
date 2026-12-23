import ts from 'typescript'
import {getApplicationSources} from '../watch-builder'


/** A single icon can be embedded in several modules. Keep only their paths across builds. */
interface WatchedSVG {
	watcher: ts.FileWatcher
	importers: Set<string>
	code?: string
}


/** SVG contents affect JavaScript without changing the TypeScript program or its source versions. */
export function watchEmbeddedSVGs(
	host: ts.WatchCompilerHostOfConfigFile<ts.EmitAndSemanticDiagnosticsBuilderProgram>,
	getPaths: (source: ts.SourceFile) => string[],
	reportDiagnostic: ts.DiagnosticReporter,
	system: ts.System
) {
	let watched = new Map<string, WatchedSVG>()
	let dependencies = new Map<string, string[]>()
	let previous = new WeakSet<ts.SourceFile>()
	let pending = new Set<string>()
	let timer: ReturnType<typeof setTimeout> | undefined
	let builder: ts.EmitAndSemanticDiagnosticsBuilderProgram
	let afterProgramCreate = host.afterProgramCreate

	host.afterProgramCreate = program => {
		builder = program
		updateWatches(program.getProgram())
		afterProgramCreate?.(program)
	}

	/** Keep compressed code only while its file is watched. Failed loads are retried. */
	return (fileName: string, load: () => string) => {
		let entry = watched.get(keyOf(fileName))
		return entry ? entry.code ??= load() : load()
	}

	/** Use the same key for import paths, cache entries and file notifications. */
	function keyOf(fileName: string) {
		return system.useCaseSensitiveFileNames ? fileName : fileName.toLowerCase()
	}

	/** Retain unchanged importer edges and detach only replaced or removed sources. */
	function updateWatches(program: ts.Program) {
		let sources = getApplicationSources(program)
		let current = new WeakSet(sources)

		for (let [name, keys] of dependencies) {
			let source = program.getSourceFile(name)
			if (source && current.has(source) && previous.has(source)) {
				continue
			}

			for (let key of keys) {
				watched.get(key)?.importers.delete(name)
			}
			dependencies.delete(name)
		}

		for (let source of sources) {
			if (previous.has(source)) {
				continue
			}

			let paths = getPaths(source)
			if (paths.length) {
				dependencies.set(source.fileName, paths.map(keyOf))
			}

			for (let fileName of paths) {
				let key = keyOf(fileName)
				let entry = watched.get(key)
				if (!entry) {
					let watcher = host.watchFile(fileName, () => scheduleEmit(key), 250, host.watchOptionsToExtend)
					entry = {watcher, importers: new Set()}
					watched.set(key, entry)
				}

				entry.importers.add(source.fileName)
			}
		}

		previous = current
		for (let [key, entry] of watched) {
			if (entry.importers.size === 0) {
				entry.watcher.close()
				watched.delete(key)
			}
		}
	}

	/** Coalesce editor saves and changes to multiple icons in the same module. */
	function scheduleEmit(key: string) {
		let entry = watched.get(key)
		if (entry) {
			entry.code = undefined
		}

		pending.add(key)
		clearTimeout(timer)
		timer = setTimeout(emitImporters, 100)
	}

	/** Resolve against the latest builder in case TypeScript rebuilt during the debounce. */
	function emitImporters() {
		let importers = new Set<string>()
		for (let key of pending) {
			for (let fileName of watched.get(key)?.importers ?? []) {
				importers.add(fileName)
			}
		}
		pending.clear()

		for (let fileName of importers) {
			let source = builder.getSourceFile(fileName)
			if (source) {
				let result = builder.emit(source)
				result.diagnostics.forEach(reportDiagnostic)
				if (!result.emitSkipped) {
					system.write(`SVG changed. Recompiled "${fileName}".${system.newLine}`)
				}
			}
		}
	}
}
