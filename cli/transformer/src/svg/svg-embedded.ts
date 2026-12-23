import ts from 'typescript'
import * as path from 'node:path'
import {defineVisitor, getSourceFileDiagnosticModifier, transformSession, Interpolator, InterpolationContentType, transformContext} from '../core'
import {DiagnosticCode} from '../lupos-ts-module'
import {SVGInliner} from './svg-inliner'


// `import Name from './a.svg'` -> `const Name = "..."`
// `export {default as Name} from './a.svg'`
defineVisitor([ts.SyntaxKind.ImportDeclaration, ts.SyntaxKind.ExportDeclaration], function(node: ts.ImportDeclaration | ts.ExportDeclaration) {
	if (!transformContext.embedSVG) {
		return
	}

	let svg = getEmbeddedSVG(node, transformSession.sourceFile.fileName)
	if (!svg) {
		return
	}

	let svgCode: string
	try {
		let load = () => new SVGInliner(svg.fileName, {compress: true, mainColor: '#000000'}).output()
		svgCode = transformContext.loadSVG?.(svg.fileName, load) ?? load()
	}
	catch (error) {
		if (!transformContext.program.getCompilerOptions().watch) {
			throw error
		}

		// Editors may temporarily remove or truncate an icon while saving it.
		getSourceFileDiagnosticModifier().add(
			svg.specifier.getStart(),
			svg.specifier.getWidth(),
			DiagnosticCode.Custom,
			`Failed to embed "${svg.specifier.text}": ${error instanceof Error ? error.message : error}`
		)
		svgCode = ''
	}

	Interpolator.replace(node, InterpolationContentType.Normal, () => {
		return ts.factory.createVariableStatement(
			ts.isExportDeclaration(node) ? [ts.factory.createToken(ts.SyntaxKind.ExportKeyword)] : undefined,
			ts.factory.createVariableDeclarationList(
				[
					ts.factory.createVariableDeclaration(
						svg.name,
						undefined,
						undefined,
						ts.factory.createStringLiteral(svgCode)
					),
				],
				ts.NodeFlags.Const
			)
		);
	})
})


/** The watcher must match exactly the declarations replaced during emit. */
function getEmbeddedSVG(node: ts.ImportDeclaration | ts.ExportDeclaration, sourceName: string) {
	let specifier = node.moduleSpecifier
	if (!specifier || !ts.isStringLiteral(specifier)
		|| !specifier.text.startsWith('.') || !specifier.text.endsWith('.svg')
	) {
		return
	}

	let name: ts.Identifier | undefined
	if (ts.isImportDeclaration(node)) {
		name = node.importClause?.name
	}
	else if (node.exportClause && ts.isNamedExports(node.exportClause)) {
		let elements = node.exportClause.elements
		if (elements.length === 1 && elements[0].propertyName?.text === 'default' && ts.isIdentifier(elements[0].name)) {
			name = elements[0].name
		}
	}

	if (!name) {
		return
	}

	let fileName = path.resolve(path.dirname(sourceName), specifier.text)
	return {name, specifier, fileName}
}


/** Discover dependencies even when an incremental build skips the source's first emit. */
export function getEmbeddedSVGPaths(source: ts.SourceFile): string[] {
	let paths: string[] = []
	for (let statement of source.statements) {
		if (ts.isImportDeclaration(statement) || ts.isExportDeclaration(statement)) {
			let svg = getEmbeddedSVG(statement, source.fileName)
			if (svg) {
				paths.push(svg.fileName)
			}
		}
	}

	return paths
}
