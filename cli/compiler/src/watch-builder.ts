import type ts from 'typescript'


/** Optional TypeScript builder internals used only to improve watch reuse. */
interface WatchBuilder extends ts.BuilderProgram {
	state?: {
		/** Paths marked dirty before the affected-file queue runs. */
		changedFilesSet?: Set<ts.Path>

		/** The builder copies the previous signature alongside the new source version. */
		fileInfos?: Map<ts.Path, {signature?: string}>

		/** Direct importers where signature comparison can stop propagation. */
		referencedMap?: {getKeys(path: ts.Path): Set<ts.Path> | undefined}

		/** Paths whose diagnostics survived the native dependency check. */
		semanticDiagnosticsFromOldState?: Set<ts.Path>
	}
}

/** Use TypeScript's exact declaration hashing, including diagnostic and source map handling. */
interface BuilderAPI {
	BuilderState?: {
		computeDtsSignature?(
			program: ts.Program,
			source: ts.SourceFile,
			token: ts.CancellationToken | undefined,
			host: ts.BuilderProgramHost,
			onSignature: (signature: string) => void
		): void
	}
}


/** Share the application subset across SVG scans, mirror preflight and diagnostics. */
const applicationSources = new WeakMap<ts.Program, readonly ts.SourceFile[]>()


/** Exclude libraries once per immutable program revision. */
export function getApplicationSources(program: ts.Program): readonly ts.SourceFile[] {
	let sources = applicationSources.get(program)
	if (!sources) {
		sources = program.getSourceFiles().filter(source => isApplicationSource(program, source))
		applicationSources.set(program, sources)
	}

	return sources
}


/** Application files can contain embedded icons and template checks. */
export function isApplicationSource(program: ts.Program, source: ts.SourceFile) {
	return !source.isDeclarationFile
		&& !program.isSourceFileDefaultLibrary(source)
		&& !program.isSourceFileFromExternalLibrary(source)
}


/**
 * Initially TypeScript uses source versions as provisional declaration signatures.
 * Custom emit and semantic-only builders leave these in place. On the first edit,
 * compare two declaration signatures instead of propagating a version mismatch to
 * every importer. Only touch the new builder, before it processes the change.
 */
export function prepareWatchSignatures(
	typescript: typeof ts,
	builder: WatchBuilder,
	host: ts.BuilderProgramHost,
	previous: ts.Program | undefined
) {
	let options = builder.getCompilerOptions()
	if (!previous || !options.watch || options.outFile || options.noCheck
		|| options !== previous.getCompilerOptions()
	) {
		return
	}

	let state = builder.state
	let compute = (typescript as BuilderAPI).BuilderState?.computeDtsSignature
	if (typeof compute !== 'function' || !(state?.changedFilesSet instanceof Set)
		|| !(state.fileInfos instanceof Map)
	) {
		return
	}

	// Prime direct importers as well. Otherwise a real change to an exported class
	// can propagate through an unchanged barrel whose signature is still provisional.
	let paths = new Set(state.changedFilesSet)
	for (let path of state.changedFilesSet) {
		for (let importer of state.referencedMap?.getKeys?.(path) ?? []) {
			paths.add(importer)
		}
	}

	for (let path of paths) {
		let info = state.fileInfos.get(path)
		let source = previous.getSourceFileByPath(path) as (ts.SourceFile & {version?: string}) | undefined
		if (!source || source.isDeclarationFile || !info?.signature || info.signature !== source.version) {
			continue
		}

		compute(previous, source, undefined, host, signature => {
			info.signature = signature
		})
	}
}


/** Advance dependency invalidation and schedule emit without checking files in both programs. */
export function advanceAffectedFiles(builder: ts.SemanticDiagnosticsBuilderProgram, token?: ts.CancellationToken) {
	// The ignore callback skips checking but TypeScript still visits every affected file.
	// A bundled project has a single program-wide result and cannot split checks by file.
	if (builder.getCompilerOptions().outFile) {
		builder.getSemanticDiagnostics(undefined, token)
	}
	else {
		builder.getSemanticDiagnosticsOfNextAffectedFile(token, () => true)
	}
}


/**
 * Mirrored files have no native diagnostic cache entry to copy into the next revision.
 * Include unchanged paths in TypeScript's invalidation set while it walks dependents,
 * without putting placeholder diagnostics in the native cache.
 */
export function prepareWatchReuse(builder: WatchBuilder, previous: ts.Program | undefined) {
	let state = builder.state
	let paths = state?.semanticDiagnosticsFromOldState
	if (previous?.getCompilerOptions() !== builder.getCompilerOptions()
		|| !(paths instanceof Set) || !(state?.fileInfos instanceof Map)
		|| !(state.changedFilesSet instanceof Set)
	) {
		return
	}

	for (let path of state.fileInfos.keys()) {
		if (!paths.has(path) && !state.changedFilesSet.has(path)) {
			let source = previous.getSourceFileByPath(path)
			if (source && !source.isDeclarationFile) {
				paths.add(path)
			}
		}
	}
}


/** Read after native checking. Fall back to the mirror graph if this TS version lacks the cache. */
export function getReusableSources(builder: WatchBuilder): WeakSet<ts.SourceFile> | undefined {
	let paths = builder.state?.semanticDiagnosticsFromOldState
	if (!(paths instanceof Set)) {
		return undefined
	}

	let reusable = new WeakSet<ts.SourceFile>()
	let original = builder.getProgram()
	for (let path of paths) {
		let source = original.getSourceFileByPath(path)
		if (source && !source.isDeclarationFile) {
			reusable.add(source)
		}
	}

	return reusable
}
