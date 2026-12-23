import ts from 'typescript'
import {advanceAffectedFiles, getReusableSources, prepareDeclarationEmit, prepareWatchReuse, prepareWatchSignatures, restoreIndirectDiagnostics, WatchDeclarations, WatchSignatureChange, withWatchDependencies} from './watch-builder'


/** Extend of TransformerFactory */
export interface ExtendedTransformerFactory {
	(context: ts.TransformationContext, extras: TransformerExtras): ts.Transformer<ts.SourceFile>

	/** Optional declaration metadata emitted by the same transformer. */
	afterDeclarations?(program: ts.Program): ts.TransformerFactory<ts.SourceFile | ts.Bundle>

	/** Opt in to declaration reuse when only a typed class initializer changes. */
	getDeclarationMetadata?(program: ts.Program, source: ts.SourceFile): string | undefined

	/** Release temporary transformation state even when emit throws. */
	afterEmit?(program: ts.Program): void

	/** External icons that affect this source's emitted JavaScript. */
	getEmbeddedSVGPaths?(source: ts.SourceFile): string[]
}

/** Supplies replacement semantic diagnostics without coupling the compiler to Lupos syntax. */
export interface CompilerDiagnosticProvider {
	/** Optional subset of program sources that can replace native diagnostics. */
	getDiagnosticSources?(): readonly ts.SourceFile[]

	/** Files whose native diagnostics survived TypeScript's dependency invalidation. */
	setReusableSources?(sources: WeakSet<ts.SourceFile>, change?: WatchSignatureChange, token?: ts.CancellationToken): void

	/** Return a change only after all paths to indirect consumers have been verified. */
	getPrivateChange?(): WatchSignatureChange | undefined

	/** Return `null` when this source has no mirror and native diagnostics should be used. */
	getSemanticDiagnostics(sourceFile: ts.SourceFile, cancellationToken?: ts.CancellationToken): readonly ts.Diagnostic[] | null
}

export type CompilerDiagnosticProviderFactory = (
	program: ts.Program,
	host: ts.CompilerHost,
	previousProgram?: ts.Program
) => CompilerDiagnosticProvider

/** Extra parameter for compiler transformer. */
export interface TransformerExtras {

	/** If `true`, will add js extension to imports. */
	compileToESM: boolean

	/** If `true`, will embed svg imports to code string inline. */
	embedSVG: boolean

	/** Watch-scoped loader invalidated on icon changes. */
	loadSVG?: (fileName: string, load: () => string) => string

	program: ts.BuilderProgram
	compilerDiagnosticModifier: CompilerDiagnosticModifier
}


/** Patch program host and bundle with extended transformer. */
export function patchHost(
	host: ts.ProgramHost<ts.EmitAndSemanticDiagnosticsBuilderProgram>,
	extended: ExtendedTransformerFactory,
	compileToESM: boolean,
	embedSVG: boolean,
	diagModifier: CompilerDiagnosticModifier,
	diagnosticProviderFactory?: CompilerDiagnosticProviderFactory,
	loadSVG?: TransformerExtras['loadSVG'],
	watchSystem?: ts.System
) {
	let originalHostCreateProgram = host.createProgram.bind(host)
	let programs = new WeakMap<ts.EmitAndSemanticDiagnosticsBuilderProgram, ts.Program>()
	let skipped = new WeakSet<ts.EmitAndSemanticDiagnosticsBuilderProgram>()
	let outputs: WatchDeclarations = new WeakMap()

	host.createProgram = (...args) => {
		let [rootNames, , compilerHost, oldProgram] = args
		let previousProgram = oldProgram ? programs.get(oldProgram) : undefined

		// A rejected batch consumed the affected-file queue. Retry the entire batch
		// on the next save, including unchanged files that never reached disk.
		if (oldProgram && rootNames && skipped.has(oldProgram)) {
			args[3] = undefined
		}

		let program = createWatchBuilder(originalHostCreateProgram, args, previousProgram)
		if (program === oldProgram) {
			return program
		}

		let realProgram = program.getProgram()
		programs.set(program, realProgram)

		if (compilerHost) {
			prepareWatchSignatures(ts, program, compilerHost, previousProgram)
		}

		let diagnosticProvider = compilerHost
			? diagnosticProviderFactory?.(realProgram, compilerHost, previousProgram)
			: undefined

		if (diagnosticProvider?.setReusableSources && canSplitChecks(program)) {
			prepareWatchReuse(program, previousProgram)
		}

		patchProgram(program, extended, compileToESM, embedSVG, diagModifier, diagnosticProvider,
			compilerHost?.writeFile?.bind(compilerHost), () => skipped.add(program), loadSVG, watchSystem, outputs)

		return program
	}
}


/** Keep the old builder arguments out of the long-lived emit callback's closure. */
function createWatchBuilder(
	create: ts.CreateProgram<ts.EmitAndSemanticDiagnosticsBuilderProgram>,
	args: Parameters<typeof create>,
	previous: ts.Program | undefined
) {
	return withWatchDependencies(ts, args[3], previous, () => create(...args))
}


/** Patch program and bundle with extended transformer. */
export function patchProgram(
	program: ts.EmitAndSemanticDiagnosticsBuilderProgram,
	extended: ExtendedTransformerFactory,
	compileToESM: boolean,
	embedSVG: boolean,
	diagModifier: CompilerDiagnosticModifier,
	diagnosticProvider?: CompilerDiagnosticProvider,
	defaultWrite?: ts.WriteFileCallback,
	onSkipped?: () => void,
	loadSVG?: TransformerExtras['loadSVG'],
	watchSystem?: ts.System,
	outputs?: WatchDeclarations
) {
	let standardTransformer: ts.TransformerFactory<ts.SourceFile> = (context: ts.TransformationContext) => {
		let extras: TransformerExtras = {
			compileToESM,
			embedSVG,
			loadSVG,
			program: program!,	// Use newly updated program.
			compilerDiagnosticModifier: diagModifier,
		}

		return extended(context, extras)
	}

	let declarations = extended.afterDeclarations?.(program.getProgram())
	let deferredSemanticDiagnostics: Map<string, readonly ts.Diagnostic[]> = new Map()
	let emitting = false
	let originalGetSemanticDiagnostics = program.getSemanticDiagnostics.bind(program)
	let originalEmit = program.emit.bind(program)

	// `emitFilesAndReportErrors` asks for semantic diagnostics before emitting.
	// Defer those diagnostics until emit finishes, when the transformer has
	// supplied its additions and deletions. Both methods are public BuilderProgram
	// APIs, so this does not depend on TypeScript's internal builder state.
	program.getSemanticDiagnostics = (sourceFile, cancellationToken) => {
		if (emitting && program.getCompilerOptions().noEmitOnError) {
			return []
		}
		if (emitting || program.getCompilerOptions().listFilesOnly) {
			return originalGetSemanticDiagnostics(sourceFile, cancellationToken)
		}

		let diagnostics = sourceFile
			? diagnosticProvider?.getSemanticDiagnostics(sourceFile, cancellationToken)
				?? originalGetSemanticDiagnostics(sourceFile, cancellationToken)
			: collectDiagnostics(program, originalGetSemanticDiagnostics, diagnosticProvider, cancellationToken)

		deferredSemanticDiagnostics.set(sourceFile?.fileName ?? '', diagnostics)
		return []
	}

	program.emit = (targetSourceFile, writeFile, cancellationToken, emitOnlyDtsFiles, existingTransformers): ts.EmitResult => {
		let transformers: ts.CustomTransformers = {
			...existingTransformers,
			before: [...existingTransformers?.before ?? [], standardTransformer],
			afterDeclarations: declarations
				? [...existingTransformers?.afterDeclarations ?? [], declarations]
				: existingTransformers?.afterDeclarations,
		}

		let options = program.getCompilerOptions()
		let gated = options.noEmitOnError && !options.noEmit
		let pending: (() => void)[] | undefined
		let original = program.getProgram()
		let getSemantic = original.getSemanticDiagnostics

		// TypeScript checks the builder and the underlying Program before running
		// transforms. Delay only semantic errors until Lupos has added and removed
		// diagnostics. Syntax, option and declaration checks remain TypeScript's.
		if (gated) {
			pending = []
			if (!deferredSemanticDiagnostics.has('')) {
				program.getSemanticDiagnostics(undefined, cancellationToken)
			}

			original.getSemanticDiagnostics = () => []
			let batch = pending
			let writer: ts.WriteFileCallback = writeFile ?? defaultWrite ?? ts.sys.writeFile
			writeFile = (...args) => batch.push(() => writer(...args))
		}

		let declaration = watchSystem && defaultWrite && extended.getDeclarationMetadata
			&& !targetSourceFile && !writeFile && !emitOnlyDtsFiles && !existingTransformers
			&& deferredSemanticDiagnostics.get('')?.length === 0
			? prepareDeclarationEmit(ts, program, watchSystem, defaultWrite, extended.getDeclarationMetadata,
				diagnosticProvider?.getPrivateChange ? outputs : undefined, diagnosticProvider?.getPrivateChange?.())
			: undefined

		emitting = true
		let emitResult: ts.EmitResult
		try {
			emitResult = originalEmit(targetSourceFile, declaration?.writer ?? writeFile, cancellationToken, emitOnlyDtsFiles, transformers)
		}
		finally {
			emitting = false
			if (gated) {
				original.getSemanticDiagnostics = getSemantic
			}

			extended.afterEmit?.(original)
		}

		let diagnostics = diagModifier.modifyDiagnostics(
			program,
			[...deferredSemanticDiagnostics.values()].flat().concat(emitResult.diagnostics)
		)

		deferredSemanticDiagnostics.clear()

		if (!emitResult.emitSkipped && !diagnostics.length) {
			declaration?.commit()
		}

		if (pending) {
			if (diagnostics.some(d => d.category === ts.DiagnosticCategory.Error)
				|| program.getConfigFileParsingDiagnostics().some(d => d.category === ts.DiagnosticCategory.Error)
			) {
				onSkipped?.()
				return {emitSkipped: true, diagnostics}
			}

			for (let write of pending) {
				write()
			}
		}

		return {...emitResult, diagnostics}
	}
}

/** Keep complete native caches for persisted builds, bundled emit and error-gated emit. */
function canSplitChecks(program: ts.BuilderProgram) {
	let options = program.getCompilerOptions()
	return options.watch && !options.outFile && !options.noCheck && !options.noEmitOnError
		&& !options.incremental && !options.composite
}


/** Advance the native graph before asking the provider which files need mirrors. */
function collectDiagnostics(
	program: ts.EmitAndSemanticDiagnosticsBuilderProgram,
	getNative: ts.BuilderProgram['getSemanticDiagnostics'],
	provider: CompilerDiagnosticProvider | undefined,
	cancellationToken?: ts.CancellationToken
): readonly ts.Diagnostic[] {
	if (!provider) {
		return getNative(undefined, cancellationToken)
	}

	let nativeDiagnostics: readonly ts.Diagnostic[] | undefined
	let change: WatchSignatureChange | undefined
	if (canSplitChecks(program)) {
		change = advanceAffectedFiles(program, cancellationToken)
	}
	else {
		nativeDiagnostics = getNative(undefined, cancellationToken)
	}

	// The native diagnostics queue has drained. Affected files (including indirect
	// consumers of changed declarations) have now been removed from this set.
	if (provider.setReusableSources && program.getCompilerOptions().watch) {
		let reusable = getReusableSources(program)
		if (reusable) {
			provider.setReusableSources(reusable, change, cancellationToken)
			let verified = change?.copied && provider.getPrivateChange?.()
			if (change && verified && verified.changed === change.changed) {
				restoreIndirectDiagnostics(program, change, verified.indirect)
			}
		}
	}

	let replacements = new Set<ts.SourceFile>()
	let results: ts.Diagnostic[] = []

	for (let sourceFile of provider.getDiagnosticSources?.() ?? program.getSourceFiles()) {
		let diagnostics = provider.getSemanticDiagnostics(sourceFile, cancellationToken)
		if (diagnostics !== null) {
			replacements.add(sourceFile)
			results.push(...diagnostics)
		}
	}

	if (nativeDiagnostics) {
		return nativeDiagnostics.filter(d => !d.file || !replacements.has(d.file)).concat(results)
	}

	// Even with skipLibCheck the native builder may report resolution diagnostics
	// for declarations. Only omit files whose diagnostics were replaced above.
	for (let sourceFile of program.getSourceFiles()) {
		if (!replacements.has(sourceFile)) {
			results.push(...getNative(sourceFile, cancellationToken))
		}
	}

	return results
}


interface DiagnosticLike {
	file?: ts.SourceFile,
	start: number | undefined,
	code: number
}


export class CompilerDiagnosticModifier {

	/** They are not using source file as key, because source files may be updated without re-compiling. */
	private added: Map<string, ts.Diagnostic[]> = new Map()
	private deleted: Map<string, DiagnosticLike[]> = new Map()

	/** Check whether diagnostic has been deleted. */
	hasDeleted(diag: DiagnosticLike): boolean {
		if (!diag.file) {
			return false
		}

		let deletedDiags = this.deleted.get(diag.file.fileName)
		if (!deletedDiags) {
			return false
		}

		return this.testExistingIn(diag, deletedDiags)
	}

	/** Note it doesn't validate filename. */
	private testExistingIn(diag: ts.Diagnostic | DiagnosticLike, list: DiagnosticLike[]): boolean {
		return !!list.find(d => d.start === diag.start && d.code === diag.code)
	}

	/** Add custom diagnostics. */
	add(fileName: string, diags: ts.Diagnostic[]) {
		if (diags.length === 0) {
			return
		}

		this.added.set(fileName, diags)
	}

	/** Delete diagnostics. */
	delete(fileName: string, diags: DiagnosticLike[]) {
		if (diags.length === 0) {
			return
		}

		this.deleted.set(fileName, diags)
	}

	/** Apply transformer additions and deletions to diagnostics through public APIs. */
	modifyDiagnostics(program: ts.BuilderProgram, diagnostics: readonly ts.Diagnostic[]): ts.Diagnostic[] {
		// A watch host owns one project. A solution build shares this modifier
		// across projects, so absence from one project doesn't imply removal.
		let watch = program.getCompilerOptions().watch
		if (watch) {
			for (let fileName of this.deleted.keys()) {
				if (!program.getSourceFile(fileName)) {
					this.deleted.delete(fileName)
				}
			}
		}

		let modified: ts.Diagnostic[] = []

		for (let diag of diagnostics) {
			if (!this.hasDeleted(diag)) {
				modified.push(diag)
			}
		}

		for (let [fileName, added] of this.added) {
			if (program.getSourceFile(fileName)) {
				modified.push(...added)
			}
			else if (watch) {

				// Removed files never reach beforeVisitSourceFile again. Their
				// diagnostics otherwise keep the entire source tree alive.
				this.added.delete(fileName)
			}
		}

		return deduplicateDiagnostics(modified)
	}

	/** Before visit a source file, clean all the modification of it. */
	beforeVisitSourceFile(file: ts.SourceFile) {
		this.added.delete(file.fileName)
		this.deleted.delete(file.fileName)
	}
}


/** Help function to remove duplicate diagnostics. */
function deduplicateDiagnostics(diagnostics: ts.Diagnostic[]): ts.Diagnostic[] {
	let seen: Set<string> = new Set()
	let deduplicated: ts.Diagnostic[] = []

	for (let diagnostic of diagnostics) {
		let key = [
			diagnostic.file?.fileName ?? '',
			diagnostic.start ?? -1,
			diagnostic.length ?? -1,
			diagnostic.category,
			diagnostic.code,
			ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n'),
		].join(':')

		if (!seen.has(key)) {
			seen.add(key)
			deduplicated.push(diagnostic)
		}

	}

	return deduplicated
}
