import ts from 'typescript'
import {DeclarationScopeTree, defineVisitor, getSourceFileDiagnosticModifier, InterpolationContentType, Interpolator, Modifier, transformContext, transformSession} from '../../core'
import {Analyzer, diagnosePaint, HTMLRoot, TemplateDiagnostics, TemplateSlotPlaceholder} from '../../lupos-ts-module'
import {PaintTemplateEmitter} from './emitter'


/** Compile only the public paint tag, including aliases resolved by the TypeScript checker. */
defineVisitor(ts.SyntaxKind.TaggedTemplateExpression, function(node: ts.TaggedTemplateExpression) {
	let imported = transformContext.helper.symbol.resolveImport(node.tag)
	if (imported?.moduleName !== 'lupos.paint' || imported.memberName !== 'paint') {
		return
	}

	Modifier.removeImportOf(node.tag)

	let {string, mapper} = TemplateSlotPlaceholder.toTemplateContent(node.template)
	let root = HTMLRoot.fromString(string)
	let values = TemplateSlotPlaceholder.extractTemplateValues(node.template)
	
	let emitter = new PaintTemplateEmitter(
		'paint', node.template, string, root, values, mapper, DeclarationScopeTree, transformContext.helper
	)

	let diagnostics = new TemplateDiagnostics(Analyzer.ofContext(ts, transformContext.program))
	diagnostics.diagnoseHTMLSyntax(emitter, getSourceFileDiagnosticModifier())
	diagnosePaint(emitter, getSourceFileDiagnosticModifier())
	emitter.parse()

	// Nested templates and observed reads must already have their replacements.
	return () => {
		transformSession.onJustVisited(() => {
			let result = emitter.output()
			Interpolator.replace(node, InterpolationContentType.Normal, () => result)
		})
	}
})
