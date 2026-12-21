import ts from 'typescript'
import {helperOfContext} from '../../lupos-ts-module'
import {MethodTrackingFlags} from '../../lupos-ts-module/helper/method-tracking'
import {defineVisitor, Interpolator, Modifier, transformContext} from '../../core'


/** Erase only compiler markers, retaining unrelated decorators and their imports. */
defineVisitor(ts.SyntaxKind.Decorator, node => {
	if (ts.isDecorator(node) && transformContext.helper.access.trackingDecorator(node)) {
		Modifier.removeImportOf(node)
		Interpolator.remove(node)
	}
})


/** A union receiver must opt out on every possible field declaration. */
export function isUntrackedProperty(declarations: readonly ts.Declaration[] | undefined): boolean {
	if (!declarations?.length) {
		return false
	}

	for (let decl of declarations) {
		if (!(ts.isPropertyDeclaration(decl) || ts.isPropertySignature(decl))
			|| transformContext.helper.access.trackingMetadata(decl).flags !== MethodTrackingFlags.Untracked
		) {
			return false
		}
	}
	return true
}


/** Publish erased annotations to downstream consumers, including declaration-only builds. */
export function emitTrackingDeclarations(program: ts.Program): ts.TransformerFactory<ts.SourceFile | ts.Bundle> {
	return context => {
		let {access, symbol} = helperOfContext(ts, program)

		/** Overload signatures are emitted without their decorated implementation. */
		function visit(node: ts.Node): ts.Node {
			let result = ts.visitEachChild(node, visit, context)
			if (!ts.isClassDeclaration(node) && !ts.isPropertyDeclaration(node) && !ts.isMethodDeclaration(node)) {
				return result
			}

			let original = ts.getOriginalNode(node)
			if (ts.isMethodDeclaration(original) && !original.body) {
				original = symbol.resolveDeclarations(original.name, ts.isMethodDeclaration)?.find(decl => decl.body) ?? original
			}

			if (ts.canHaveDecorators(original)) {
				for (let decorator of ts.getDecorators(original) ?? []) {
					let marker = access.trackingDecorator(decorator)
					if (marker && !ts.getJSDocTags(original).some(tag => tag.tagName.text === marker.name)) {
						let keys = marker.keys?.length ? ' ' + marker.keys.join(', ') : ''
						ts.addSyntheticLeadingComment(result, ts.SyntaxKind.MultiLineCommentTrivia, '* @' + marker.name + keys + ' ', true)
					}
				}
			}

			return result
		}

		return root => ts.visitEachChild(root, visit, context)
	}
}
