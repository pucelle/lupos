import ts from 'typescript'
import {DeclarationScopeTree, Modifier, transformContext} from '../core'


/** Creates an assignment that replaces a callback without resetting the listener's `once` state. */
export function emitHandlerAssignment(binding: ts.Identifier, handler: ts.Expression) {
	let factory = transformContext.factory
	return factory.createAssignment(factory.createPropertyAccessExpression(binding, 'handler'), handler)
}


/** Creates filter settings shared by all instances of a template event declaration. */
export function emitEventModifiers(names: readonly string[], host: 'paint' | 'html'): ts.Expression[] {
	if (!names.length) {
		return []
	}

	let factory = transformContext.factory
	let args = names.map(name => factory.createStringLiteral(name))

	// The host can register these listeners without preparing filters.
	if (host === 'paint' ? names.every(name => name === 'once') : names.length === 1 && names[0] === 'native') {
		return [factory.createArrayLiteralExpression(args)]
	}

	Modifier.addImport('$eventModifiers', 'lupos')

	let id = factory.createUniqueName('$modifiers')
	let prepare = factory.createCallExpression(factory.createIdentifier('$eventModifiers'), undefined, args)
	ts.addSyntheticLeadingComment(prepare, ts.SyntaxKind.MultiLineCommentTrivia, '#__PURE__', false)

	let declaration = factory.createVariableDeclaration(id, undefined, undefined, prepare)
	let list = factory.createVariableDeclarationList([declaration], ts.NodeFlags.Const)
	DeclarationScopeTree.getTopmost().addStatements([factory.createVariableStatement(undefined, list)])

	return [id]
}
