import ts from 'typescript'
import {Helper, helperOfContext} from '../lupos-ts-module/helper'
import {MirrorDocument} from '../lupos-ts-module/ts-mirror/types'


/**
 * Identify a direct dependency used exclusively as a static tag in a private method.
 * This is evidence about one edge only. Another import path can still expose the
 * changed type, so this observation must never suppress diagnostics or emit.
 */
export function isPrivateTemplateImport(
	program: ts.Program,
	source: ts.SourceFile,
	dependency: ts.SourceFile,
	document: MirrorDocument
): boolean {
	let helper = helperOfContext(ts, program)
	let binding = findComponentImport(helper, source, dependency)
	if (!binding) {
		return false
	}

	// Identifiers cover aliases, type references, inferred results and interpolations.
	// Require a single spelling as well so escaped identifiers cannot hide a use.
	let name = binding.text
	if (binding.getText(source) !== name || helper.someInward(source, node =>
		ts.isIdentifier(node) && node !== binding && node.text === name
		|| ts.isImportTypeNode(node) || ts.isImportEqualsDeclaration(node)
		|| ts.isModuleDeclaration(node) || ts.isCallExpression(node) && node.expression.kind === ts.SyntaxKind.ImportKeyword
	)) {
		return false
	}

	// A symbol anchor is created by the template parser. It distinguishes real
	// tags from similar text in comments, attributes, strings or unrelated tags.
	let found = false
	let start = binding.getStart(source)
	for (let pos = source.text.indexOf(name); pos >= 0; pos = source.text.indexOf(name, pos + name.length)) {
		let end = pos + name.length
		if (pos === start || /[$\w]/.test(source.text.charAt(pos - 1)) || /[$\w]/.test(source.text.charAt(end))) {
			continue
		}

		if (!document.mappings.some(mapping => mapping.kind === 'symbol-anchor'
			&& mapping.originalStart === pos && mapping.originalEnd === end)
			|| !isPrivateTag(helper, source, pos)
		) {
			return false
		}

		found = true
	}

	return found
}


/** Require one direct, unaliased class import. Leave barrels and merged symbols to TypeScript. */
function findComponentImport(helper: Helper, source: ts.SourceFile, dependency: ts.SourceFile) {
	let binding: ts.Identifier | undefined
	for (let statement of source.statements) {
		if (ts.isExportDeclaration(statement) || ts.isExportAssignment(statement)) {
			return undefined
		}
		if (!ts.isImportDeclaration(statement)) {
			continue
		}

		let module = helper.symbol.resolveSymbol(statement.moduleSpecifier, true)
		if (!module?.declarations?.length) {
			return undefined
		}
		if (!module.declarations.includes(dependency)) {
			continue
		}

		let clause = statement.importClause
		let imports = clause?.namedBindings
		if (binding || module.declarations.length !== 1 || clause?.name || clause?.isTypeOnly
			|| !imports || !ts.isNamedImports(imports) || imports.elements.length !== 1
		) {
			return undefined
		}

		let item = imports.elements[0]
		let declarations = helper.symbol.resolveDeclarations(item.name)
		if (item.propertyName || item.isTypeOnly || declarations?.length !== 1
			|| !ts.isClassDeclaration(declarations[0]) || declarations[0].parent !== dependency
		) {
			return undefined
		}

		binding = item.name
	}

	return binding
}


/** Only the literal part of a Lupos template inside a private method body qualifies. */
function isPrivateTag(helper: Helper, source: ts.SourceFile, pos: number) {
	let text = source.text
	if (text[pos - 1] !== '<' && text.slice(pos - 2, pos) !== '</') {
		return false
	}

	let node = helper.getNodeAtOffset(source, pos)
	let tag = node && helper.findOutward(node, ts.isTaggedTemplateExpression)
	let method = tag && helper.findOutward(tag, ts.isMethodDeclaration)
	if (!tag || !method?.body || method.body.pos > pos
		|| !(ts.getCombinedModifierFlags(method) & ts.ModifierFlags.Private)
	) {
		return false
	}

	let imported = helper.symbol.resolveImport(tag.tag)
	return imported?.moduleName === 'lupos.html' && (imported.memberName === 'html' || imported.memberName === 'svg')
}
