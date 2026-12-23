import ts from 'typescript'
import type {CompilerDiagnosticProvider, CompilerDiagnosticProviderFactory} from '../../../compiler/out/patch'
import {getApplicationSources, WatchSignatureChange} from '../../../compiler/out/watch-builder'
import {
	getPaintTemplateDiagnostics,
	mapMirrorSpanToOriginal,
	MirrorDocument,
} from '../lupos-ts-module/ts-mirror'
import {isMirrorableSourceFile} from './mirror-program'
import {getMirrorSemanticService, MirrorSemanticService} from './semantic-service'


/** Create one cached mirror diagnostic service for a real Program. */
export const createLuposMirrorDiagnosticProvider: CompilerDiagnosticProviderFactory = (program, host, previousProgram) => {
	return new LuposMirrorDiagnosticProvider(program, host, previousProgram)
}

/** Map shared mirror diagnostics back to one original TypeScript Program. */
class LuposMirrorDiagnosticProvider implements CompilerDiagnosticProvider {

	/** Original Program used to classify application and library sources. */
	private readonly program: ts.Program

	/** Program-wide semantic service shared with transformer type queries. */
	private readonly service: MirrorSemanticService

	/**
	 * Final mapped diagnostics keyed by SourceFile identity in this Program revision.
	 * `null` is a cached instruction to retain native TypeScript diagnostics.
	 */
	private readonly diagnosticsCache: WeakMap<ts.SourceFile, readonly ts.Diagnostic[] | null> = new WeakMap()

	constructor(program: ts.Program, host: ts.CompilerHost, previousProgram?: ts.Program) {
		this.program = program
		this.service = getMirrorSemanticService(program, host, previousProgram)
	}

	/** Libraries and declarations never need diagnostic replacements. */
	getDiagnosticSources() {
		return getApplicationSources(this.program)
	}

	/** Use the original builder's dependency check before constructing the mirror program. */
	setReusableSources(sources: WeakSet<ts.SourceFile>, change?: WatchSignatureChange, token?: ts.CancellationToken) {
		this.service.setReusableSources(sources, change)

		// Check the boundary first, even when a downstream file precedes it in source order.
		// The normal pass reads these same results from diagnosticsCache in reporting order.
		if (change?.copied && change.branches.size) {
			for (let path of change.branches) {
				let source = this.program.getSourceFileByPath(path)
				if (!source || !change.stableImporters.has(path)) {
					return
				}

				this.getSemanticDiagnostics(source, token)
			}

			this.service.restorePrivateDiagnostics()
		}
	}

	/** Checked template-only branches may allow declaration reuse after diagnostics. */
	getPrivateChange() {
		return this.service.getPrivateChange()
	}

	getSemanticDiagnostics(sourceFile: ts.SourceFile, cancellationToken?: ts.CancellationToken): readonly ts.Diagnostic[] | null {

		// Arrays and `null` are both terminal cached values; `undefined` alone means
		// this provider has not processed the source yet.
		let cached = this.diagnosticsCache.get(sourceFile)
		if (cached !== undefined) {
			return cached
		}

		if (!isMirrorableSourceFile(this.program, sourceFile)) {
			this.diagnosticsCache.set(sourceFile, null)
			return null
		}

		cancellationToken?.throwIfCancellationRequested()

		if (this.service.hasDeferredDiagnostics(sourceFile)) {
			return []
		}

		// Normal emission runs these checks in the transformer. Editors and noEmit builds skip it.
		let options = this.program.getCompilerOptions()
		
		let structural = options.noEmit || options.emitDeclarationOnly
			? getPaintTemplateDiagnostics(ts, this.program, sourceFile)
			: []

		let context = this.service.getContext(sourceFile)
		if (!context && structural.length) {
			let diagnostics = [...this.program.getSemanticDiagnostics(sourceFile, cancellationToken), ...structural]
			this.diagnosticsCache.set(sourceFile, diagnostics)
			return diagnostics
		}

		if (!context) {

			// The compiler patch interprets `null` as "use native diagnostics". An
			// empty array instead means a mirrored file was checked and has no errors.
			this.diagnosticsCache.set(sourceFile, null)
			return null
		}

		let {document, sourceFile: mirrorSourceFile} = context
		
		let diagnostics = this.service.getSemanticDiagnostics(context, cancellationToken)
			.map(diagnostic => mapDiagnostic(diagnostic, document, sourceFile, mirrorSourceFile))
			.filter((diagnostic): diagnostic is ts.Diagnostic => diagnostic !== null)
			.concat(structural)

		if (!diagnostics.length) {
			this.service.markClean(sourceFile)
		}

		this.diagnosticsCache.set(sourceFile, diagnostics)
		return diagnostics
	}
}

function mapDiagnostic(
	diagnostic: ts.Diagnostic,
	document: MirrorDocument,
	realSourceFile: ts.SourceFile,
	mirrorSourceFile: ts.SourceFile
): ts.Diagnostic | null {
	if (diagnostic.start === undefined) {
		return diagnostic.file === mirrorSourceFile
			? {...diagnostic, file: realSourceFile}
			: diagnostic
	}

	let span = mapMirrorSpanToOriginal(document, {
		start: diagnostic.start,
		length: diagnostic.length ?? 0,
	}, 'diagnostic')

	if (!span) {
		return null
	}

	return {
		...diagnostic,
		file: realSourceFile,
		start: span.start,
		length: span.length,
		messageText: mapGeneratedNameInMessage(diagnostic, span, realSourceFile, mirrorSourceFile),
		relatedInformation: diagnostic.relatedInformation
			?.map(related => mapRelatedInformation(related, document, realSourceFile, mirrorSourceFile))
			.filter((related): related is ts.DiagnosticRelatedInformation => related !== null),
	}
}

/** Replace a generated diagnostic subject with its mapped source expression. */
function mapGeneratedNameInMessage(
	diagnostic: ts.Diagnostic,
	span: {start: number, length: number},
	realSourceFile: ts.SourceFile,
	mirrorSourceFile: ts.SourceFile
): string | ts.DiagnosticMessageChain {
	let generatedName = mirrorSourceFile.text.slice(diagnostic.start!, diagnostic.start! + (diagnostic.length ?? 0))
	if (!/^\$LUPOS_MIRROR_\d+$/.test(generatedName)) {
		return diagnostic.messageText
	}

	let sourceExpression = realSourceFile.text.slice(span.start, span.start + span.length)

	return replaceDiagnosticSubject(diagnostic.messageText, generatedName, sourceExpression)
}

/** Preserve diagnostic chains while replacing only the quoted generated subject. */
function replaceDiagnosticSubject(
	message: string | ts.DiagnosticMessageChain,
	generatedName: string,
	sourceExpression: string
): string | ts.DiagnosticMessageChain {
	let replace = (text: string) => text.split(`'${generatedName}'`).join(`'${sourceExpression}'`)

	if (typeof message === 'string') {
		return replace(message)
	}
	else {
		return {
			...message,
			messageText: replace(message.messageText),
			next: message.next?.map(child => replaceDiagnosticSubject(child, generatedName, sourceExpression) as ts.DiagnosticMessageChain),
		}
	}
}

function mapRelatedInformation(
	diagnostic: ts.DiagnosticRelatedInformation,
	document: MirrorDocument,
	realSourceFile: ts.SourceFile,
	mirrorSourceFile: ts.SourceFile
): ts.DiagnosticRelatedInformation | null {
	if (diagnostic.file !== mirrorSourceFile) {
		return diagnostic
	}

	if (diagnostic.start === undefined) {
		return {...diagnostic, file: realSourceFile}
	}

	let span = mapMirrorSpanToOriginal(document, {
		start: diagnostic.start,
		length: diagnostic.length ?? 0,
	}, 'diagnostic')

	return span
		? {...diagnostic, file: realSourceFile, start: span.start, length: span.length}
		: null
}
