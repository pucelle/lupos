import ts from 'typescript'
import {helperOfContext} from '../../lupos-ts-module'
import {defineSessionState, defineVisitor, Interpolator, Modifier, transformContext} from '../../core'


/** Field tracking is independent of observation of the field's value. */
const getExclusions = defineSessionState('UntrackedFields', () => new WeakMap<ts.Declaration, boolean>())


/** Remove only the Lupos marker, retaining other field decorators. */
defineVisitor(ts.SyntaxKind.Decorator, node => {
	if (ts.isDecorator(node) && ts.isPropertyDeclaration(node.parent)
		&& isUntrackedDecorator(node, transformContext.helper)
	) {
		Modifier.removeImportOf(node)
		Interpolator.remove(node)
	}
})


/** A union receiver must opt out on every possible declaration. */
export function isUntrackedProperty(declarations: readonly ts.Declaration[] | undefined): boolean {
	return !!declarations?.length && declarations.every(isExcluded)
}


/** Cache the marker independently of access-specific observation inference. */
function isExcluded(decl: ts.Declaration): boolean {
	if (!ts.isPropertyDeclaration(decl) && !ts.isPropertySignature(decl)) {
		return false
	}

	let cache = getExclusions()
	let result = cache.get(decl)
	if (result === undefined) {
		result = hasTag(decl) || ts.isPropertyDeclaration(decl)
			&& !!ts.getDecorators(decl)?.some(deco => isUntrackedDecorator(deco, transformContext.helper))
		cache.set(decl, result)
	}

	return result
}


/** Interfaces and emitted declarations carry the marker as JSDoc. */
function hasTag(node: ts.Node): boolean {
	return ts.getJSDocTags(node).some(tag => tag.tagName.text === 'untracked')
}


/** Resolve named, renamed and namespace imports without matching unrelated decorators. */
function isUntrackedDecorator(node: ts.Decorator, helper: ReturnType<typeof helperOfContext>): boolean {
	return helper.symbol.isImportedFrom(node.expression, 'untracked', 'lupos')
}


/** Publish the marker even when only declarations are being emitted. */
export function emitUntrackedDeclarations(program: ts.Program): ts.TransformerFactory<ts.SourceFile | ts.Bundle> {
	return context => {
		let helper = helperOfContext(ts, program)

		/** Recover decorators from the original field before TypeScript erased them. */
		function visit(node: ts.Node): ts.Node {
			if (ts.isPropertyDeclaration(node)) {
				let field = ts.getOriginalNode(node, ts.isPropertyDeclaration)
				if (field && ts.getDecorators(field)?.some(deco => isUntrackedDecorator(deco, helper)) && !hasTag(field)) {
					ts.addSyntheticLeadingComment(node, ts.SyntaxKind.MultiLineCommentTrivia, '* @untracked ', true)
				}
				return node
			}

			return ts.visitEachChild(node, visit, context)
		}

		return root => ts.visitEachChild(root, visit, context)
	}
}
