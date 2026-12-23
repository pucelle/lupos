import ts from 'typescript'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {helperOfContext} from '../lupos-ts-module'


/** Reuse hashes across source emission, declaration emission and template references. */
const HASHES = new WeakMap<ts.Program, WeakMap<ts.ClassDeclaration, string | null>>()

/** Package identity is shared by classes defined in the same directory. */
const PACKAGE_ROOTS = new WeakMap<ts.Program, Map<string, {name: string, root: string}>>()


/** A source class and each reference to it must use the same declaration identity. */
export function getComponentHash(node: ts.ClassDeclaration, program: ts.Program): string | undefined {
	let hashes = HASHES.get(program)
	if (!hashes) {
		HASHES.set(program, hashes = new WeakMap())
	}

	let cached = hashes.get(node)
	if (cached !== undefined) {
		return cached ?? undefined
	}

	let hash: string | undefined
	if (node.getSourceFile().isDeclarationFile) {
		hash = readDeclarationHash(node)
	}
	else if (helperOfContext(ts, program).objectLike.isDerivedOf(node, 'Component', 'lupos.html')) {
		hash = hashDeclaration(node, program)
	}

	hashes.set(node, hash ?? null)
	return hash
}


/** Published classes carry their original hash even when their declarations move. */
function readDeclarationHash(node: ts.ClassDeclaration): string | undefined {
	for (let member of node.members) {
		if (!ts.isPropertyDeclaration(member) || !ts.isIdentifier(member.name)
			|| member.name.text !== 'HydrationHash'
			|| !member.modifiers?.some(modifier => modifier.kind === ts.SyntaxKind.StaticKeyword)
		) {
			continue
		}

		let type = member.type
		let literal = type && ts.isUnionTypeNode(type) ? type.types[0] : type
		let value = literal && ts.isLiteralTypeNode(literal) ? literal.literal : member.initializer
		if (value && ts.isStringLiteral(value) && /^[\w-]{4}$/.test(value.text)) {
			return value.text
		}
	}

	return undefined
}


/** Local classes can have the same name in separate scopes. Normalize line endings for their offsets. */
function hashDeclaration(node: ts.ClassDeclaration, program: ts.Program): string {
	let source = node.getSourceFile()
	let filename = path.resolve(program.getCurrentDirectory(), source.fileName)
	let {name, root} = getPackageRoot(path.dirname(filename), program)
	let relative = path.relative(root, filename).replace(/\\/g, '/')
	let key = name + '/' + relative + ':' + (node.name?.text ?? 'default')

	if (node.parent !== source) {
		key += ':' + source.text.slice(0, node.getStart(source)).replace(/\r\n/g, '\n').length
	}

	return createHash('sha256').update(key).digest().subarray(0, 3).toString('base64url')
}


/** Use the package name and relative source path, independent of the checkout and output directories. */
function getPackageRoot(directory: string, program: ts.Program) {
	let roots = PACKAGE_ROOTS.get(program)
	if (!roots) {
		PACKAGE_ROOTS.set(program, roots = new Map())
	}

	let cached = roots.get(directory)
	if (cached) {
		return cached
	}

	let manifest = ts.findConfigFile(directory, ts.sys.fileExists, 'package.json')
	let options = program.getCompilerOptions()
	let config = options.configFilePath
	let root = manifest ? path.dirname(manifest)
		: typeof config === 'string' ? path.dirname(config)
		: options.rootDir ?? program.getCurrentDirectory()
	let name = manifest ? ts.readConfigFile(manifest, ts.sys.readFile).config?.name : undefined
	let result = {name: name ?? '', root}
	roots.set(directory, result)
	return result
}


/** Tracking decorators are unchanged by a literal edit. Package names can still change independently. */
export function getDeclarationMetadata(program: ts.Program, source: ts.SourceFile): string | undefined {
	let hashes = ''
	for (let statement of source.statements) {
		if (ts.isModuleDeclaration(statement)) {
			return undefined
		}

		if (ts.isClassDeclaration(statement)) {
			hashes += getComponentHash(statement, program) ?? '-'
		}
	}

	return hashes
}


/** Add the hash to emitted class declarations, including declaration-only builds. */
export function emitComponentDeclarations(program: ts.Program): ts.TransformerFactory<ts.SourceFile | ts.Bundle> {
	return context => {
		let factory = context.factory

		function visit(node: ts.Node): ts.Node {
			if (!ts.isClassDeclaration(node)) {
				return ts.visitEachChild(node, visit, context)
			}

			let original = ts.getOriginalNode(node, ts.isClassDeclaration)
			let hash = original && getComponentHash(original, program)
			if (!hash) {
				return node
			}

			// Keep the literal in the declaration AST while allowing a subclass to have a different hash.
			let property = factory.createPropertyDeclaration(
				[factory.createModifier(ts.SyntaxKind.StaticKeyword), factory.createModifier(ts.SyntaxKind.ReadonlyKeyword)],
				'HydrationHash',
				undefined,
				factory.createUnionTypeNode([
					factory.createLiteralTypeNode(factory.createStringLiteral(hash)),
					factory.createKeywordTypeNode(ts.SyntaxKind.StringKeyword),
				]),
				undefined
			)

			return factory.updateClassDeclaration(node, node.modifiers, node.name,
				node.typeParameters, node.heritageClauses, [property, ...node.members])
		}

		return root => ts.visitEachChild(root, visit, context)
	}
}
