import type ts from 'typescript'


/** Declaration shape and version tracked by the TypeScript builder. */
interface FileInfo {
	version: string
	signature?: string
	affectsGlobalScope?: boolean
}


/** The dependency graph is read-only after TypeScript constructs the builder. */
interface DependencyState {
	fileInfos: Map<ts.Path, FileInfo>
	referencedMap: NonNullable<WatchBuilder['state']>['referencedMap']
	useFileVersionAsSignature: boolean
}


/** Optional TypeScript builder internals used only to improve watch reuse. */
interface WatchBuilder extends ts.BuilderProgram {
	state?: {
		/** TypeScript schedules JS and declaration output separately after checking. */
		affectedFilesPendingEmit?: Map<ts.Path, number>

		/** Paths marked dirty before the affected-file queue runs. */
		changedFilesSet?: Set<ts.Path>

		/** Files whose signatures TypeScript actually visited during this revision. */
		hasCalledUpdateShapeSignature?: Set<ts.Path>

		/** The builder copies the previous signature alongside the new source version. */
		fileInfos?: Map<ts.Path, FileInfo>

		/** TypeScript compares this entry with the current signature during invalidation. */
		oldSignatures?: Map<ts.Path, string | false>

		/** Direct importers where signature comparison can stop propagation. */
		referencedMap?: {
			getKeys(path: ts.Path): Set<ts.Path> | undefined
			getValues(path: ts.Path): Set<ts.Path> | undefined
		}

		/** Raw checker results before program-level diagnostics are merged. */
		semanticDiagnosticsPerFile?: Map<ts.Path, readonly ts.Diagnostic[]>

		/** Paths whose diagnostics survived the native dependency check. */
		semanticDiagnosticsFromOldState?: Set<ts.Path>
	}
}

/** Use TypeScript's exact declaration hashing, including diagnostic and source map handling. */
interface BuilderAPI {
	BuilderFileEmit?: {AllJs: number, Dts: number}
	StructureIsReused?: {Completely: number}
	BuilderState?: {
		create?(program: ts.Program, oldState: WatchBuilder['state'], disableVersion: boolean): DependencyState

		updateSignatureOfFile?(state: NonNullable<WatchBuilder['state']>, signature: string, path: ts.Path): void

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

/** Revisions whose dependency graph can be reused for a typed literal edit. */
const localEdits = new WeakMap<ts.Program, ts.Path>()

/** A single module changed with the same resolution and no global declarations. */
const moduleEdits = new WeakSet<ts.Program>()

/** Only the last typed edit needs a graph key because its source identity changes. */
const declarations = new WeakMap<object, {path: ts.Path, metadata: string, name: string, text: string}>()


/** A clean output fingerprint contains no source nodes or checker references. */
interface DeclarationFingerprint {
	name: string
	hash: string
	bytes: number
	metadata: string
	options: ts.CompilerOptions
}


/** The watch host owns these entries only while TypeScript retains the corresponding source. */
export type WatchDeclarations = WeakMap<ts.SourceFile, DeclarationFingerprint>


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
 * Both builders normally resolve every import again, including in unchanged libraries.
 * Keep each builder's own graph so generated template imports stay independent.
 * TypeScript 6.0 has no host hook for the initial state. Scope the override to one
 * synchronous call and delegate any unrelated or nested build to TypeScript.
 */
export function withWatchDependencies<T>(
	typescript: typeof ts,
	oldBuilder: WatchBuilder | undefined,
	previous: ts.Program | undefined,
	build: () => T
): T {
	let api = typescript as BuilderAPI
	let factory = api.BuilderState
	let create = factory?.create
	let expected = oldBuilder?.state
	if (!previous || !expected?.referencedMap || expected.oldSignatures?.size
		|| typescript.versionMajorMinor !== '6.0' || !factory || typeof create !== 'function'
		|| !Object.getOwnPropertyDescriptor(factory, 'create')?.writable
	) {
		return build()
	}

	factory.create = (program, state, disableVersion) => {
		if (state === expected && !disableVersion) {
			let reused = reuseDependencies(typescript, previous, program, expected)
			if (reused) {
				return reused
			}
		}

		return create(program, state, disableVersion)
	}

	try {
		return build()
	}
	finally {
		factory.create = create
	}
}


/** Require identical resolution, source order and identities except for one local literal. */
function reuseDependencies(
	typescript: typeof ts,
	previous: ts.Program,
	current: ts.Program & {structureIsReused?: number},
	state: NonNullable<WatchBuilder['state']>
): DependencyState | undefined {
	let options = current.getCompilerOptions()
	let reuse = (typescript as BuilderAPI).StructureIsReused
	if (!options.watch || options !== previous.getCompilerOptions() || current.getProjectReferences()?.length
		|| options.incremental || options.composite || options.outFile || options.noCheck
		|| !reuse || current.structureIsReused !== reuse.Completely || !(state.fileInfos instanceof Map)
	) {
		return undefined
	}

	let before = previous.getSourceFiles()
	let after = current.getSourceFiles()
	if (before.length !== after.length || state.fileInfos.size !== after.length) {
		return undefined
	}

	let changed: ts.Path | undefined
	let version: string | undefined
	for (let i = 0; i < after.length; i++) {
		let source = after[i] as ts.SourceFile & {resolvedPath?: ts.Path, version?: string}
		if (source === before[i]) {
			continue
		}

		if (changed || !source.resolvedPath || !source.version || !state.fileInfos.has(source.resolvedPath)
			|| source.fileName !== before[i].fileName || !onlyFieldLiteralChanged(typescript, before[i], source)
		) {
			return undefined
		}

		changed = source.resolvedPath
		version = source.version
	}

	if (!changed || !version) {
		return undefined
	}

	// Signatures are mutated by the affected-file queue, so never share file info records.
	current.getTypeChecker()
	let fileInfos = new Map<ts.Path, FileInfo>()
	for (let [path, info] of state.fileInfos) {
		fileInfos.set(path, {...info, version: path === changed ? version : info.version})
	}

	localEdits.set(current, changed)
	return {fileInfos, referencedMap: state.referencedMap, useFileVersionAsSignature: false}
}


/**
 * Typed literal edits can reuse their own declaration. A private component
 * dependency can reuse only indirect declarations. Check actual output and
 * component metadata before removing either kind of work from the queue.
 */
export function prepareDeclarationEmit(
	typescript: typeof ts,
	builder: WatchBuilder,
	system: ts.System,
	write: ts.WriteFileCallback,
	getMetadata: (program: ts.Program, source: ts.SourceFile) => string | undefined,
	outputs?: WatchDeclarations,
	privateChange?: WatchSignatureChange
) {
	let options = builder.getCompilerOptions()
	let state = builder.state
	let graph = state?.referencedMap
	let queue = state?.affectedFilesPendingEmit
	let kinds = (typescript as BuilderAPI).BuilderFileEmit
	let program = builder.getProgram()
	let path = localEdits.get(program)
	if (!graph || !kinds || !options.declaration || options.declarationMap || options.emitDeclarationOnly
		|| options.noEmit || options.noEmitOnError || options.listEmittedFiles || options.emitBOM
		|| !(queue instanceof Map) || !system.getFileSize
	) {
		return undefined
	}

	if (!path || queue.size !== 1) {
		if (!outputs || !system.createHash || !queue.size) {
			return undefined
		}

		if (privateChange && moduleEdits.has(program)) {
			for (let path of privateChange.indirect) {
				let source = program.getSourceFileByPath(path)
				if (source && queue.get(path) === kinds.Dts
					&& matchesDeclaration(system, outputs.get(source), options, () => getMetadata(program, source))
				) {
					queue.delete(path)
				}
			}
		}

		return recordDeclarations(typescript, program, outputs, write, system.createHash.bind(system), getMetadata)
	}

	let kind = queue.get(path)
	let source = program.getSourceFileByPath(path)
	if (!kind || !(kind & kinds.AllJs) || (kind & kinds.Dts) !== kinds.Dts || !source) {
		return undefined
	}

	let metadata = getMetadata(program, source)
	if (metadata === undefined) {
		return undefined
	}

	let cached = declarations.get(graph)
	if (cached?.path === path && cached.metadata === metadata && system.fileExists(cached.name)
		&& system.getFileSize(cached.name) === Buffer.byteLength(cached.text)
		&& system.readFile(cached.name) === cached.text
	) {
		queue.set(path, kind & kinds.AllJs)
		return undefined
	}

	declarations.delete(graph)
	let output: {name: string, text: string} | undefined
	let writer: ts.WriteFileCallback = (name, text, bom, onError, sources, data) => {
		write(name, text, bom, onError, sources, data)
		if (sources?.length === 1 && typescript.getOriginalNode(sources[0]) === source && name.endsWith('.d.ts')) {
			output = {name, text}
		}
	}

	return {
		writer,
		commit() {
			if (output) {
				declarations.set(graph, {path, metadata, ...output})
			}
		},
	}
}


/** Check the file on disk as an editor or another process may have changed it since the last emit. */
function matchesDeclaration(
	system: ts.System,
	cached: DeclarationFingerprint | undefined,
	options: ts.CompilerOptions,
	metadata: () => string | undefined
) {
	if (!cached || cached.options !== options || !system.fileExists(cached.name)
		|| system.getFileSize?.(cached.name) !== cached.bytes || metadata() !== cached.metadata
	) {
		return false
	}

	let text = system.readFile(cached.name)
	return text !== undefined && system.createHash?.(text) === cached.hash
}


/** Publish fingerprints only when the whole batch has emitted without diagnostics. */
function recordDeclarations(
	typescript: typeof ts,
	program: ts.Program,
	outputs: WatchDeclarations,
	write: ts.WriteFileCallback,
	hash: (text: string) => string,
	getMetadata: (program: ts.Program, source: ts.SourceFile) => string | undefined
) {
	let pending = new Map<ts.SourceFile, Pick<DeclarationFingerprint, 'name' | 'hash' | 'bytes'>>()
	let writer: ts.WriteFileCallback = (name, text, bom, onError, sources, data) => {
		write(name, text, bom, onError, sources, data)
		if (sources?.length === 1 && name.endsWith('.d.ts')) {
			let source = typescript.getOriginalNode(sources[0], typescript.isSourceFile)
			if (source) {
				outputs.delete(source)
				pending.set(source, {name, hash: hash(text), bytes: Buffer.byteLength(text)})
			}
		}
	}

	return {
		writer,
		commit() {
			let options = program.getCompilerOptions()
			for (let [source, output] of pending) {
				let metadata = getMetadata(program, source)
				if (metadata !== undefined) {
					outputs.set(source, {...output, metadata, options})
				}
			}
		},
	}
}


/** Start beyond direct users. Never treat a cycle back to the changed file as an indirect edge. */
function getIndirectPaths(
	graph: NonNullable<DependencyState['referencedMap']>,
	changed: ts.Path,
	direct: Set<ts.Path>
) {
	let indirect = new Set<ts.Path>()

	/** A Set visits each newly discovered path once even when consumers import one another. */
	function visit(path: ts.Path) {
		for (let next of graph.getKeys(path) ?? []) {
			if (next !== changed && !direct.has(next)) {
				indirect.add(next)
			}
		}
	}

	direct.forEach(visit)
	indirect.forEach(visit)
	return indirect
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
	let api = typescript as BuilderAPI
	let compute = api.BuilderState?.computeDtsSignature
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

		compute(previous, source, undefined, host, signature => info.signature = signature)
	}

	// An explicitly typed field keeps its declaration when only its literal changes.
	// The normal affected-file queue still checks and emits the changed source.
	let current = builder.getProgram() as ts.Program & {structureIsReused?: number}
	if (state.changedFilesSet.size === 1 && typeof api.BuilderState?.updateSignatureOfFile === 'function'
		&& api.StructureIsReused && current.structureIsReused === api.StructureIsReused.Completely
		&& !options.incremental && !options.composite
	) {
		let path = state.changedFilesSet.values().next().value!
		let signature = state.fileInfos.get(path)?.signature
		let before = previous.getSourceFileByPath(path)
		let after = current.getSourceFileByPath(path)

		if (signature && before && after && onlyFieldLiteralChanged(typescript, before, after)) {

			// TypeScript still compares old and new signatures when visiting re-exports.
			state.oldSignatures ??= new Map()
			state.oldSignatures.set(path, signature)
			api.BuilderState.updateSignatureOfFile(state, signature, path)
		}
		else if (before && after && !current.getProjectReferences()?.length
			&& isLocalModule(typescript, before) && isLocalModule(typescript, after)
		) {
			moduleEdits.add(current)
		}
	}
}


/** Module and global augmentations can affect consumers outside the import graph. */
function isLocalModule(typescript: typeof ts, source: ts.SourceFile) {
	return source.fileName.endsWith('.ts') && !source.isDeclarationFile && typescript.isExternalModule(source)
		&& !source.statements.some(typescript.isModuleDeclaration)
		&& !(source as ts.SourceFile & {parseDiagnostics?: ts.Diagnostic[]}).parseDiagnostics?.length
}


/** Both parses must differ solely inside the same explicitly typed class field. */
function onlyFieldLiteralChanged(typescript: typeof ts, before: ts.SourceFile, after: ts.SourceFile) {
	if (before.isDeclarationFile || !typescript.isExternalModule(before) || before.text === after.text) {
		return false
	}

	let offset = 0
	while (before.text.charCodeAt(offset) === after.text.charCodeAt(offset)) {
		offset++
	}

	let oldValue = getFieldLiteral(typescript, before, offset)
	let newValue = getFieldLiteral(typescript, after, offset)
	return oldValue && newValue && oldValue.kind === newValue.kind
		&& oldValue.getStart(before) === newValue.getStart(after)
		&& before.text.slice(oldValue.end) === after.text.slice(newValue.end)
}


/** Exclude inferred types, computed expressions, nested classes and incomplete edits. */
function getFieldLiteral(typescript: typeof ts, file: ts.SourceFile, offset: number) {
	if ((file as ts.SourceFile & {parseDiagnostics?: ts.Diagnostic[]}).parseDiagnostics?.length) {
		return undefined
	}

	for (let statement of file.statements) {
		if (statement.end < offset || !typescript.isClassDeclaration(statement)) {
			continue
		}

		for (let member of statement.members) {
			if (member.end < offset || !typescript.isPropertyDeclaration(member)) {
				continue
			}

			let value = member.initializer
			if (value && value.end >= offset && value.getStart(file) <= offset
				&& (member.type?.kind === typescript.SyntaxKind.NumberKeyword && typescript.isNumericLiteral(value)
					|| member.type?.kind === typescript.SyntaxKind.StringKeyword && typescript.isStringLiteral(value))
			) {
				return value
			}
		}
	}

	return undefined
}


/**
 * Keep the same inputs TypeScript reads from a restored incremental build.
 * Copy only committed data. A live builder also owns the checker, emit queues
 * and source lists, and may still be queried by a client of the old revision.
 */
export function snapshotWatchBuilder(typescript: typeof ts, builder: WatchBuilder, host: ts.BuilderProgramHost) {
	let options = builder.getCompilerOptions()
	let state = builder.state
	let compute = (typescript as BuilderAPI).BuilderState?.computeDtsSignature
	if (!options.watch || options.incremental || options.composite || options.outFile || options.noCheck
		|| typeof compute !== 'function' || state?.changedFilesSet?.size !== 0 || state.oldSignatures?.size
		|| !(state.fileInfos instanceof Map) || !(state.semanticDiagnosticsPerFile instanceof Map)
		|| !state.referencedMap?.getKeys || !state.referencedMap.getValues
	) {
		return undefined
	}

	let program = builder.getProgram()
	let fileInfos = new Map(state.fileInfos)
	for (let [path, info] of fileInfos) {
		if (info.signature !== info.version || !state.referencedMap.getKeys(path)?.size) {
			continue
		}

		// Once the checker is gone we cannot prime the old declaration on demand.
		// Only imported modules can propagate a provisional signature to consumers.
		let source = program.getSourceFileByPath(path)
		if (source && isApplicationSource(program, source)) {
			compute(program, source, undefined, host, signature => fileInfos.set(path, {...info, signature}))
		}
	}

	return {
		compilerOptions: options,
		fileInfos,
		referencedMap: state.referencedMap,

		// Some clean templates contain raw diagnostics inside replaced spans.
		// TypeScript remaps these to current sources and invalidates affected paths.
		semanticDiagnosticsPerFile: state.semanticDiagnosticsPerFile,
	}
}


/** A single changed declaration and direct importers with confirmed stable signatures. */
export interface WatchSignatureChange {
	/** The only module whose own source changed. */
	changed: ts.Path

	/** Direct users for which TypeScript recomputed the same declaration hash. */
	stableImporters: Set<ts.Path>

	/** Every path to indirect consumers starts at one of these direct importers. */
	branches: Set<ts.Path>

	/** Candidates beyond direct importers, excluding other dirty paths. */
	indirect: Set<ts.Path>

	/** Only diagnostics already remapped to the new revision by TypeScript are eligible. */
	copied?: Map<ts.Path, readonly ts.Diagnostic[]>
}


/** Advance dependency invalidation and schedule emit without checking files in both programs. */
export function advanceAffectedFiles(
	builder: ts.SemanticDiagnosticsBuilderProgram,
	token?: ts.CancellationToken,
	nativeChange?: ts.Path
): WatchSignatureChange | undefined {
	// The ignore callback skips checking but TypeScript still visits every affected file.
	// A bundled project has a single program-wide result and cannot split checks by file.
	if (builder.getCompilerOptions().outFile) {
		builder.getSemanticDiagnostics(undefined, token)
		return undefined
	}

	// The queue overwrites signatures and drops oldSignatures when it drains.
	// Observe the comparison without changing the graph or either diagnostics cache.
	let before = captureSignatures(builder, nativeChange)
	builder.getSemanticDiagnosticsOfNextAffectedFile(token, () => true)
	if (!before) {
		return undefined
	}

	let {changed, signature, importers, state, files} = before
	let current = files.get(changed)
	let checked = state.hasCalledUpdateShapeSignature
	if (!checked?.has(changed) || !current?.signature || current.signature === current.version
		|| current.signature === signature
	) {
		return undefined
	}

	let stableImporters = new Set<ts.Path>()
	for (let [path, previous] of importers) {
		if (checked.has(path) && files.get(path)?.signature === previous) {
			stableImporters.add(path)
		}
	}

	let branches = new Set<ts.Path>()
	for (let path of before.direct) {
		if (before.graph.getKeys(path)?.size) {
			branches.add(path)
		}
	}

	return {changed, stableImporters, branches, indirect: before.indirect, copied: before.copied}
}


/** Skip startup, local literal edits, new files and provisional source-version hashes. */
function captureSignatures(builder: WatchBuilder, nativeChange: ts.Path | undefined) {
	let state = builder.state
	let options = builder.getCompilerOptions()
	if (!options.watch || options.incremental || options.composite || options.noCheck
		|| options.assumeChangesOnlyAffectDirectDependencies || options.isolatedModules
		|| !state?.changedFilesSet?.size || !state.fileInfos || !state.referencedMap?.getKeys
		|| localEdits.has(builder.getProgram())
	) {
		return undefined
	}

	// A deferred mirror may also contain unrelated new modules. Follow the native
	// edit only when none of those other modules has an incoming dependency.
	let changed = nativeChange ?? state.changedFilesSet.values().next().value!
	if (!state.changedFilesSet.has(changed)) {
		return undefined
	}
	if (state.changedFilesSet.size > 1) {
		if (!nativeChange) {
			return undefined
		}
		for (let path of state.changedFilesSet) {
			if (path !== changed) {
				let source = builder.getProgram().getSourceFileByPath(path)
				if (!source || state.referencedMap.getKeys(path)?.size || state.fileInfos.get(path)?.affectsGlobalScope) {
					return undefined
				}
			}
		}
	}

	let info = state.fileInfos.get(changed)
	let direct = state.referencedMap.getKeys(changed)
	if (!info?.signature || info.signature === info.version || info.affectsGlobalScope || !direct?.size) {
		return undefined
	}

	let importers = new Map<ts.Path, string>()
	for (let path of direct) {
		let item = state.fileInfos.get(path)
		if (item?.signature && item.signature !== item.version && path !== changed) {
			importers.set(path, item.signature)
		}
	}

	let graph = state.referencedMap
	let indirect = getIndirectPaths(graph, changed, direct)
	let copied: Map<ts.Path, readonly ts.Diagnostic[]> | undefined
	if ((nativeChange || moduleEdits.has(builder.getProgram())) && state.semanticDiagnosticsFromOldState
		&& state.semanticDiagnosticsPerFile && indirect.size
	) {
		copied = new Map()
		for (let path of indirect) {
			let diagnostics = state.semanticDiagnosticsPerFile.get(path)
			if (diagnostics && state.semanticDiagnosticsFromOldState.has(path)) {
				copied.set(path, diagnostics)
			}
		}
	}

	return {
		changed,
		signature: info.signature,
		importers,
		state,
		files: state.fileInfos,
		direct,
		graph,
		indirect,
		copied,
	}
}


/** Restore only the intersection of both graphs after checking all direct branches. */
export function restoreIndirectDiagnostics(builder: WatchBuilder, change: WatchSignatureChange, verified: Set<ts.Path>) {
	let state = builder.state
	if (!change.copied || !state?.semanticDiagnosticsFromOldState || !state.semanticDiagnosticsPerFile) {
		return
	}

	for (let [path, diagnostics] of change.copied) {
		if (verified.has(path) && !state.semanticDiagnosticsPerFile.has(path)) {
			state.semanticDiagnosticsPerFile.set(path, diagnostics)
			state.semanticDiagnosticsFromOldState.add(path)
		}
	}

	change.copied = undefined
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
