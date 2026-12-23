import ts from 'typescript'
import {isApplicationSource as isMirrorableSourceFile, prepareWatchSignatures} from '../../../compiler/out/watch-builder'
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
	oldProgram?: ts.SemanticDiagnosticsBuilderProgram
): ts.SemanticDiagnosticsBuilderProgram {
	let oldSourceProgram = oldProgram?.getProgram()
	let setup = createMirrorProgramSetup(realProgram, realHost, documents, oldSourceProgram, true)

	try {
		let builder = ts.createSemanticDiagnosticsBuilderProgram(
			setup.rootNames,
			setup.options,
			setup.host,
			oldProgram,
			undefined,
			setup.projectReferences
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
	requireSourceVersions: boolean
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

	// This cache belongs to one mirror Program construction. Canonical names make
	// repeated host calls converge on one entry, while `null` records a completed
	// negative lookup and prevents files without templates from being parsed again.
	let documentsByFile = new Map<string, MirrorDocument | null>(
		documentList.map(document => [canonicalizeFileName(document.fileName, realHost), document])
	)

	// Limit negative lookups to this synchronous build so new files remain visible in watch mode.
	let existence: Map<string, boolean> | undefined = new Map()

	let host: ts.CompilerHost = {
		...realHost,

		// During structure reuse TypeScript prefers this optional watch-host shortcut.
		// The original host returns unmirrored files, so use our getSourceFile for both paths.
		getSourceFileByPath: undefined,

		fileExists(fileName) {

			let cached = existence?.get(fileName)
			if (cached !== undefined) {
				return cached
			}

			let found = !!documentsByFile.get(canonicalizeFileName(fileName, realHost))
				|| !!originalProgram?.getSourceFile(fileName)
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

		getSourceFile(fileName, languageVersion, onError, shouldCreateNewSourceFile) {
			let original = originalProgram?.getSourceFile(fileName)
			let document = getDocument(fileName, original)

			if (document) {

				// Reusing the old SourceFile preserves its parsed AST and the builder's
				// semantic cache. Text equality is safe because a SourceFile is immutable.
				let oldSourceFile = oldProgram?.getSourceFile(fileName)
				if (!shouldCreateNewSourceFile && oldSourceFile?.text === document.mirrorText) {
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
		},
	}

	/**
	 * Build and cache a mirror at the point where TypeScript loads its source.
	 *
	 * A cached null means the provider has already ruled this file out.
	 */
	function getDocument(fileName: string, sourceFile: ts.SourceFile | undefined): MirrorDocument | null {
		let canonicalName = canonicalizeFileName(fileName, realHost)
		let cached = documentsByFile.get(canonicalName)
		
		if (cached !== undefined) {
			return cached
		}

		let document = sourceFile && provider && originalProgram && isMirrorableSourceFile(originalProgram, sourceFile)
			? provider(sourceFile)
			: null

		documentsByFile.set(canonicalName, document)
		return document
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
			originalProgram = undefined
			provider = null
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
