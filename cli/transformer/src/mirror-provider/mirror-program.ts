import ts from 'typescript'
import {isApplicationSource as isMirrorableSourceFile, prepareWatchSignatures, snapshotWatchBuilder, withWatchDependencies} from '../../../compiler/out/watch-builder'
import {MirrorDocument} from '../lupos-ts-module'


/**
 * Create a mirror document when the secondary Program requests its source.
 * Returning `null` caches that the file must remain its original source.
 */
export type MirrorDocumentProvider = (sourceFile: ts.SourceFile) => MirrorDocument | null

/** Program inputs using a host that supplies mirrored source files lazily. */
interface MirrorProgramSetup {
	rootNames: readonly string[]
	options: ts.CompilerOptions
	host: ts.CompilerHost
	projectReferences: readonly ts.ProjectReference[] | undefined
	releaseInputs: () => void
}

/** TypeScript's incremental builder compares the original host file behind package redirects. */
interface BuilderSourceFile extends ts.SourceFile {
	version?: string
	redirectInfo?: {unredirected: ts.SourceFile}
}


/** A deferred revision keeps parsed templates and dependency data without a checker. */
interface MirrorSnapshot {
	state: NonNullable<ReturnType<typeof snapshotWatchBuilder>>
	sources: Map<string, ts.SourceFile>
}


/** A warm builder can be reused directly until repeated unrelated saves justify a snapshot. */
export type MirrorBuilderInput = ts.SemanticDiagnosticsBuilderProgram | MirrorSnapshot


/** Keep the active builder intact for any remaining queries against the old revision. */
export function snapshotMirrorBuilder(
	builder: ts.SemanticDiagnosticsBuilderProgram,
	host: ts.CompilerHost,
	documents: WeakMap<ts.SourceFile, MirrorDocument | null>,
	program: ts.Program
): MirrorBuilderInput {
	let state = snapshotWatchBuilder(ts, builder, host)
	if (!state) {
		return builder
	}

	let sources = new Map<string, ts.SourceFile>()
	for (let original of program.getSourceFiles()) {
		if (documents.get(original)) {
			let source = builder.getSourceFile(original.fileName)
			if (source) {
				sources.set(source.fileName, source)
			}
		}
	}

	return {state, sources}
}


/** Create a secondary Program with mirrored sources replacing their originals. */
export function createMirrorProgram(
	realProgram: ts.Program,
	realHost: ts.CompilerHost,
	documents: MirrorDocument | Iterable<MirrorDocument> | MirrorDocumentProvider,
	oldProgram?: ts.Program
): ts.Program {
	let setup = createMirrorProgramSetup(realProgram, realHost, documents, oldProgram, false)

	try {
		return ts.createProgram({
			rootNames: setup.rootNames,
			options: setup.options,
			host: setup.host,
			oldProgram,
			projectReferences: setup.projectReferences,
		})
	}
	finally {
		setup.releaseInputs()
	}
}

/** Create an incremental semantic builder with mirrored sources replacing their originals. */
export function createMirrorBuilderProgram(
	realProgram: ts.Program,
	realHost: ts.CompilerHost,
	documents: MirrorDocument | Iterable<MirrorDocument> | MirrorDocumentProvider,
	previous?: MirrorBuilderInput
): ts.SemanticDiagnosticsBuilderProgram {
	let oldProgram = previous && 'getProgram' in previous ? previous : undefined
	let oldSourceProgram = oldProgram?.getProgram()
	let snapshot = previous && 'sources' in previous && previous.state.compilerOptions === realProgram.getCompilerOptions()
		? previous
		: undefined
	let setup = createMirrorProgramSetup(realProgram, realHost, documents, oldSourceProgram, true, snapshot?.sources)

	try {
		// As with TypeScript's build-info reader, only state and getProgramOrUndefined
		// are read from a detached builder. Never call getProgram on that input.
		if (snapshot) {
			oldProgram = {
				state: snapshot.state,
				getProgramOrUndefined: () => undefined,
			} as unknown as ts.SemanticDiagnosticsBuilderProgram
		}

		let builder = withWatchDependencies(ts, oldProgram, oldSourceProgram, () =>
			ts.createSemanticDiagnosticsBuilderProgram(
				setup.rootNames,
				setup.options,
				setup.host,
				oldProgram,
				undefined,
				setup.projectReferences
			)
		)

		prepareWatchSignatures(ts, builder, setup.host, oldSourceProgram)
		return builder
	}
	finally {
		setup.releaseInputs()
	}
}

/** Whether a source belongs to the application and may require a mirror. */
export {isMirrorableSourceFile}

/** Create the shared mirror host and compiler inputs. */
function createMirrorProgramSetup(
	realProgram: ts.Program,
	realHost: ts.CompilerHost,
	documents: MirrorDocument | Iterable<MirrorDocument> | MirrorDocumentProvider,
	oldProgram: ts.Program | undefined,
	requireSourceVersions: boolean,
	previousSources?: Map<string, ts.SourceFile>
): MirrorProgramSetup {
	let options = realProgram.getCompilerOptions()
	let originalProgram: ts.Program | undefined = realProgram
	let provider = typeof documents === 'function' ? documents : null
	let documentList: MirrorDocument[]
	if (typeof documents === 'function') {
		documentList = []
	}
	else if ('mirrorText' in documents) {
		documentList = [documents]
	}
	else {
		documentList = [...documents]
	}

	// Keep positive results accessible to later readFile and fileExists calls.
	let documentsByFile = new Map<string, MirrorDocument>(
		documentList.map(document => [canonicalizeFileName(document.fileName, realHost), document])
	)

	// Program lookups already resolved aliases and casing. Cache by source identity
	// during construction instead of resolving every library path again.
	let requested = new Map<ts.SourceFile, MirrorDocument | null>()

	// Limit negative lookups to this synchronous build so new files remain visible in watch mode.
	let existence: Map<string, boolean> | undefined = new Map()

	let host: ts.CompilerHost = {
		...realHost,

		// During structure reuse TypeScript already has canonical paths. Always pass
		// through the mirror lookup, even when the native host has a path shortcut.
		getSourceFileByPath(fileName, path, languageVersion, onError, shouldCreateNewSourceFile) {
			return loadSource(fileName, languageVersion, onError, shouldCreateNewSourceFile, path)
		},

		fileExists(fileName) {

			let cached = existence?.get(fileName)
			if (cached !== undefined) {
				return cached
			}

			let found = !!originalProgram?.getSourceFile(fileName)
				|| documentsByFile.size > 0 && documentsByFile.has(canonicalizeFileName(fileName, realHost))
				|| realHost.fileExists(fileName)

			existence?.set(fileName, found)
			return found
		},

		readFile(fileName) {
			let original = originalProgram?.getSourceFile(fileName)
			let document = getDocument(fileName, original)

			if (document) {
				return document.mirrorText
			}

			return original?.text ?? realHost.readFile(fileName)
		},

		getSourceFile: loadSource,
	}

	/** Resolve a path once and keep the normal filename fallback for aliases and new files. */
	function loadSource(
		fileName: string,
		languageVersion: ts.ScriptTarget | ts.CreateSourceFileOptions,
		onError?: (message: string) => void,
		shouldCreateNewSourceFile?: boolean,
		path?: ts.Path
	) {
		let original = path ? originalProgram?.getSourceFileByPath(path) : undefined
		if (original?.fileName !== fileName) {
			original = originalProgram?.getSourceFile(fileName)
		}

		let document = getDocument(fileName, original)

		if (document) {

			// Reusing the old SourceFile preserves its parsed AST and the builder's
			// semantic cache. Text equality is safe because a SourceFile is immutable.
			let oldSourceFile = (path ? oldProgram?.getSourceFileByPath(path) : undefined)
				?? oldProgram?.getSourceFile(fileName)
				?? previousSources?.get(fileName)
			if (!shouldCreateNewSourceFile && oldSourceFile?.fileName === fileName && oldSourceFile.text === document.mirrorText) {
				return oldSourceFile
			}

			// A changed mirror needs a new AST. Builder Programs additionally require
			// a stable version so they can distinguish it from the previous revision.
			let sourceFile = ts.createSourceFile(fileName, document.mirrorText, languageVersion, true)
			if (requireSourceVersions) {
				setSourceVersion(sourceFile, document.mirrorText)
			}

			return sourceFile
		}

		// Files without mirrors keep the SourceFile owned by the original Program,
		// avoiding a second parse of ordinary TypeScript and declaration files.
		// Program-owned redirects must be recreated by the new builder from the original file.
		let sourceFile = (original as BuilderSourceFile | undefined)?.redirectInfo?.unredirected
			?? original
			?? realHost.getSourceFile(fileName, languageVersion, onError, shouldCreateNewSourceFile)

		if (requireSourceVersions && sourceFile) {
			setSourceVersion(sourceFile, sourceFile.text)
		}

		return sourceFile
	}

	/**
	 * Build and cache a mirror at the point where TypeScript loads its source.
	 *
	 * A cached null means the provider has already ruled this file out.
	 */
	function getDocument(fileName: string, sourceFile: ts.SourceFile | undefined): MirrorDocument | null {
		if (!provider || !originalProgram) {
			return documentsByFile.size ? documentsByFile.get(canonicalizeFileName(fileName, realHost)) ?? null : null
		}

		if (!sourceFile || !isMirrorableSourceFile(originalProgram, sourceFile)) {
			return null
		}

		let cached = requested.get(sourceFile)
		if (cached === undefined) {
			cached = provider(sourceFile)
			requested.set(sourceFile, cached)
			if (cached) {
				documentsByFile.set(canonicalizeFileName(fileName, realHost), cached)
			}
		}

		return cached
	}

	return {
		rootNames: realProgram.getRootFileNames(),
		options,
		host,
		projectReferences: realProgram.getProjectReferences(),

		// Source loading is synchronous. A deferred builder can outlive its original
		// Program, so release both that Program and the callback closing over its service.
		releaseInputs() {
			oldProgram = undefined
			previousSources = undefined
			originalProgram = undefined
			provider = null
			requested.clear()
			existence = undefined
		},
	}
}

/**
 * Add the internal version consumed by TypeScript builder programs.
 * The immutable source text is a naturally stable version across revisions.
 */
function setSourceVersion(sourceFile: ts.SourceFile, version: string) {
	let versionedSource = sourceFile as BuilderSourceFile
	versionedSource.version ??= version
}

/** Canonicalize path spelling and case so every physical file has one cache key. */
function canonicalizeFileName(fileName: string, host: ts.CompilerHost): string {
	return host.getCanonicalFileName(ts.sys.resolvePath(fileName))
}
