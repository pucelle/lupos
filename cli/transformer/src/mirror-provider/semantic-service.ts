import ts from 'typescript'
import {buildTypeScriptMirror} from '../lupos-ts-module/ts-mirror/mirror-builder'
import {MirrorDocument} from '../lupos-ts-module/ts-mirror/types'
import {createMirrorBuilderProgram} from './mirror-program'


/** The semantic program and source mappings for one original source file. */
export interface MirrorSemanticContext {
	document: MirrorDocument
	program: ts.Program
	sourceFile: ts.SourceFile
	checker: ts.TypeChecker
	nodes: Map<string, ts.Node> | null
	copies?: CopiedSpan[]
}

/** Equal-length copy with its original tie-break order and prefix maximum end. */
interface CopiedSpan {
	start: number
	end: number
	offset: number
	order: number
	maxEnd: number
}

/** A resolved node must always be queried with its owning checker. */
export interface MappedSemanticNode {
	node: ts.Node
	checker: ts.TypeChecker
}


/**
 * Services are keyed by original Program revision.
 *
 * A Program is immutable, so everything cached by its service remains valid for
 * that complete revision. Weak keys let TypeScript release an old Program and
 * its mirror service together after watch mode advances to a newer revision.
 */
const Services = new WeakMap<ts.Program, MirrorSemanticService>()


/** Get the program-wide service shared by diagnostics and transformation. */
export function getMirrorSemanticService(
	program: ts.Program,
	host?: ts.CompilerHost,
	previousProgram?: ts.Program
): MirrorSemanticService {
	let service = Services.get(program)

	if (!service) {
		let previousService = previousProgram ? Services.get(previousProgram) : undefined
		service = new MirrorSemanticService(
			program,
			host ?? ts.createCompilerHost(program.getCompilerOptions()),
			previousService
		)
		Services.set(program, service)
	}

	return service
}


/** Builds mirrors once and resolves original nodes in their semantic copies. */
export class MirrorSemanticService {

	/**
	 * Resolved mirror contexts keyed by SourceFile identity in the current Program.
	 * `null` is a cached result: the source has no mirror and must use native types.
	 */
	private contexts = new WeakMap<ts.SourceFile, MirrorSemanticContext | null>()

	/**
	 * Lazily built documents keyed by current SourceFile identity.
	 * Keeping this separate from contexts lets the compiler host request documents
	 * while the shared mirror Program is still being constructed.
	 */
	private documents = new WeakMap<ts.SourceFile, MirrorDocument | null>()

	/** Mapped and native results belong to this Program revision only. */
	private resolutions = new WeakMap<ts.Node, MappedSemanticNode>()

	/** Whether the builder's affected-file diagnostics queue has been drained. */
	private diagnosticsInitialized: boolean = false

	/** Whether the shared mirror builder and all current source contexts exist. */
	private initialized: boolean = false

	/** One incremental mirror Program shared by all files in this revision. */
	private mirrorBuilder: ts.SemanticDiagnosticsBuilderProgram | null = null

	/** Original checker, created only when a node has no semantic mirror copy. */
	private originalChecker: ts.TypeChecker | null = null

	/** Immutable original Program represented by this service. */
	private program: ts.Program

	/** Original host reused as the base of the secondary mirror host. */
	private host: ts.CompilerHost

	/**
	 * Previous revision retained only until initialization can reuse its builder
	 * and unchanged documents, then released to avoid extending its cache lifetime.
	 */
	private previousService: MirrorSemanticService | null

	constructor(program: ts.Program, host: ts.CompilerHost, previousService?: MirrorSemanticService) {
		this.program = program
		this.host = host
		this.previousService = previousService?.initialized ? previousService : null
	}

	/** Get the same mirror context for both diagnostics and mapped queries. */
	getContext(source: ts.SourceFile): MirrorSemanticContext | null {
		if (!this.initialized) {
			if (!this.getDocument(source)) {
				return null
			}

			this.initialize()
		}

		return this.contexts.get(source) ?? null
	}

	/** Share preflight results with the mirror host, including negative lookups. */
	private getDocument(source: ts.SourceFile): MirrorDocument | null {
		let cached = this.documents.get(source)
		if (cached !== undefined) {
			return cached
		}

		let document = this.getPreviousDocument(source)
		if (document === undefined) {
			document = source.isDeclarationFile ? null : buildTypeScriptMirror(ts, this.program, source)
		}

		this.documents.set(source, document)
		return document
	}

	/** Create the shared Program and build mirrors as its host requests sources. */
	private initialize() {

		// Passing the previous builder lets TypeScript reuse unchanged parsed files,
		// module resolution, and semantic dependency state across watch revisions.
		let oldMirrorBuilder = this.previousService?.initialized
			? this.previousService.mirrorBuilder ?? undefined
			: undefined

		let mirrorBuilder = createMirrorBuilderProgram(
			this.program, this.host, source => this.getDocument(source), oldMirrorBuilder
		)

		let program = mirrorBuilder.getProgram()
		let checker = program.getTypeChecker()

		// The mirror host is lazy, so TypeScript may not request every source while
		// constructing the Program. Complete both caches here; an absent document is
		// deliberately stored as `null` so later queries do not rebuild it.
		for (let source of this.program.getSourceFiles()) {
			let document = this.documents.has(source)
				? this.documents.get(source)!
				: this.getPreviousDocument(source) ?? null

			this.documents.set(source, document)

			if (document) {
				let sourceFile = program.getSourceFile(source.fileName)!
				this.contexts.set(source, {document, program, sourceFile, checker, nodes: null})
			}
			else {
				this.contexts.set(source, null)
			}
		}
		
		this.mirrorBuilder = mirrorBuilder
		this.previousService = null
		this.initialized = true
	}

	/** Get cached or affected semantic diagnostics from the shared mirror builder. */
	getSemanticDiagnostics(
		context: MirrorSemanticContext,
		cancellationToken?: ts.CancellationToken
	): readonly ts.Diagnostic[] {
		if (!this.diagnosticsInitialized) {

			// A builder tracks an affected-file queue independently of direct per-file
			// queries. Advance it once so subsequent queries observe the current graph
			// and can use TypeScript's cached diagnostics for unaffected files.
			this.mirrorBuilder!.getSemanticDiagnostics(undefined, cancellationToken)
			this.diagnosticsInitialized = true
		}

		return this.mirrorBuilder!.getSemanticDiagnostics(context.sourceFile, cancellationToken)
	}

	/**
	 * Get a document cached for the same unchanged source in the previous revision.
	 * `undefined` means it must be rebuilt; `null` means the previous build already
	 * proved that this source needs no mirror and that result can also be reused.
	 */
	private getPreviousDocument(source: ts.SourceFile): MirrorDocument | null | undefined {
		let previous = this.previousService
		if (!previous?.initialized) {
			return undefined
		}

		let previousSource = previous.program.getSourceFile(source.fileName)
		if (!previousSource
			|| previousSource.text !== source.text
			|| !previous.documents.has(previousSource)
		) {
			return undefined
		}

		return previous.documents.get(previousSource)!
	}

	/** Resolve a complete node span; ordinary nodes retain their original checker. */
	resolveNode(node: ts.Node): MappedSemanticNode {
		let cached = this.resolutions.get(node)
		if (cached) {
			return cached
		}

		let source = node.getSourceFile()
		let context = source ? this.getContext(source) : null
		let mirrored = context && this.findCopy(context, node, node.getStart(source))
		let result: MappedSemanticNode

		if (context && mirrored) {
			result = {node: mirrored, checker: context.checker}
		}
		else {
			this.originalChecker ??= this.program.getTypeChecker()
			result = {node, checker: this.originalChecker}
		}

		if (source && node.pos >= 0) {
			this.resolutions.set(node, result)
		}

		return result
	}

	/** Prefer the shortest enclosing copy that contains an exact node of the same kind. */
	private findCopy(context: MirrorSemanticContext, node: ts.Node, start: number) {
		let copies = context.copies ??= indexCopies(context.document)
		let low = 0
		let high = copies.length

		while (low < high) {
			let mid = (low + high) >>> 1
			if (copies[mid].start <= start) {
				low = mid + 1
			}
			else {
				high = mid
			}
		}

		let best: ts.Node | undefined
		let width = Infinity
		let order = Infinity

		// Earlier spans may overlap or contain the current one.
		for (let i = low - 1; i >= 0 && copies[i].maxEnd >= node.end; i--) {
			let copy = copies[i]
			let size = copy.end - copy.start

			if (copy.end < node.end || size > width || size === width && copy.order > order) {
				continue
			}

			let key = nodeKey(start + copy.offset, node.end + copy.offset, node.kind)
			let match = this.getNodes(context).get(key)

			if (match) {
				best = match
				width = size
				order = copy.order
			}
		}

		return best
	}

	/** Build the exact-node index only when a mapped type query needs it. */
	private getNodes(context: MirrorSemanticContext): Map<string, ts.Node> {
		if (context.nodes) {
			return context.nodes
		}

		// Indexing every mirror AST node is unnecessary for diagnostics. Delay the
		// traversal until transformation asks for a type from a copied expression.
		let nodes = new Map<string, ts.Node>()
		let visit = (node: ts.Node) => {
			nodes.set(nodeKey(node.getStart(context.sourceFile), node.end, node.kind), node)
			ts.forEachChild(node, visit)
		}

		visit(context.sourceFile)
		context.nodes = nodes
		return nodes
	}

	/** Query a mapped type without mixing types from different checkers. */
	getType(node: ts.Node) {
		let resolved = this.resolveNode(node)
		return {...resolved, type: resolved.checker.getTypeAtLocation(resolved.node)}
	}
}


/** Index translations without reordering the mappings used by diagnostics. */
function indexCopies(document: MirrorDocument): CopiedSpan[] {
	let copies: CopiedSpan[] = []
	
	for (let mapping of document.mappings) {
		let {originalStart: start, originalEnd: end, mirrorStart, mirrorEnd} = mapping
		if (mapping.kind === 'copied-expression' && end - start === mirrorEnd - mirrorStart) {
			copies.push({start, end, offset: mirrorStart - start, order: copies.length, maxEnd: end})
		}
	}

	copies.sort((a, b) => a.start - b.start)
	for (let i = 1; i < copies.length; i++) {
		copies[i].maxEnd = Math.max(copies[i].end, copies[i - 1].maxEnd)
	}

	return copies
}


/** Index nodes by exact span and kind, including expressions sharing a start. */
function nodeKey(start: number, end: number, kind: ts.SyntaxKind): string {
	return `${start}:${end}:${kind}`
}
