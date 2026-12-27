import ts from 'typescript'
import {DeclarationScopeTree, Modifier, transformContext} from '../core'


/** Share the filter settings of one static declaration across its template instances. */
export function emitEventModifiers(names: readonly string[], host: 'paint' | 'html'): ts.Expression[] {
	if (!names.length) {
		return []
	}

	let factory = transformContext.factory
	let args = names.map(name => factory.createStringLiteral(name))

	// These registrations bypass filter preparation in their respective runtimes.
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
