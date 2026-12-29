import ts from 'typescript'
import {Packer, transformContext} from '../core'


/** Creates a callback that sets or clears the local reference when the binding changes. */
export function createBindingRefCallback(ref: ts.Identifier) {
	let f = transformContext.factory
	let binding = f.createIdentifier('binding')
	let setter = f.createPropertyAccessExpression(ref, 'setRefValue')
	let call = f.createCallExpression(setter, undefined, [binding])

	return f.createArrowFunction(
		undefined, undefined,
		[f.createParameterDeclaration(undefined, undefined, binding)],
		undefined, undefined,
		f.createBlock([f.createExpressionStatement(call)], true)
	)
}


/** Literal keys in source evaluation order, without spreads or accessors. */
export interface FixedEntry {
	name: string
	value: ts.Expression
}


/** Keep computed, duplicate and specially ordered integer keys on the runtime path. */
export function fixedEntries(node: ts.Expression, excluded: readonly string[] = []): FixedEntry[] | null {
	node = Packer.unwrapExpression(node)
	if (!ts.isObjectLiteralExpression(node)) {
		return null
	}

	let entries: FixedEntry[] = []
	let seen = new Set<string>()
	for (let member of node.properties) {
		if (!(ts.isPropertyAssignment(member) || ts.isShorthandPropertyAssignment(member))
			|| !(ts.isIdentifier(member.name) || ts.isStringLiteral(member.name))) {
			return null
		}

		let name = member.name.text
		if (name === '__proto__' || /^\d+$/.test(name) || seen.has(name)) {
			return null
		}

		seen.add(name)
		let value = ts.isPropertyAssignment(member) ? member.initializer : member.name
		if (!excluded.includes(name)) {
			entries.push({name, value})
		}
		else if (!isStaticLiteral(value, true)) {
			// The excluded value must still run if it could have effects.
			return null
		}
	}

	return entries
}


/** A closed literal can run in a maker without reading the render scope. */
export function isStaticLiteral(node: ts.Expression, objects = false): boolean {
	node = Packer.unwrapExpression(node)

	if (ts.isStringLiteralLike(node) || ts.isNumericLiteral(node)
		|| node.kind === ts.SyntaxKind.TrueKeyword || node.kind === ts.SyntaxKind.FalseKeyword
		|| node.kind === ts.SyntaxKind.NullKeyword) {
		return true
	}

	if (ts.isPrefixUnaryExpression(node)) {
		return node.operator !== ts.SyntaxKind.PlusPlusToken && node.operator !== ts.SyntaxKind.MinusMinusToken
			&& isStaticLiteral(node.operand)
	}

	if (ts.isBinaryExpression(node)) {
		let op = node.operatorToken.kind
		return op >= ts.SyntaxKind.FirstBinaryOperator && op < ts.SyntaxKind.FirstAssignment
			&& op !== ts.SyntaxKind.InKeyword && op !== ts.SyntaxKind.InstanceOfKeyword
			&& isStaticLiteral(node.left) && isStaticLiteral(node.right)
	}

	if (ts.isConditionalExpression(node)) {
		return isStaticLiteral(node.condition)
			&& isStaticLiteral(node.whenTrue, objects) && isStaticLiteral(node.whenFalse, objects)
	}

	if (objects && ts.isArrayLiteralExpression(node)) {
		return node.elements.every(item => isStaticLiteral(item, true))
	}

	return objects && !!fixedEntries(node)?.every(entry => isStaticLiteral(entry.value, true))
}


/** Reusing an expression must not consume a second call, getter, write or allocation. */
export function canReuseValue(node: ts.Expression): boolean {
	node = Packer.unwrapExpression(node)

	if (ts.isIdentifier(node) || node.kind === ts.SyntaxKind.ThisKeyword || isStaticLiteral(node)) {
		return true
	}

	if (ts.isPropertyAccessExpression(node)) {
		let declaration = transformContext.helper.symbol.resolveDeclaration(node, ts.isPropertyDeclaration)
		return !!declaration && canReuseValue(node.expression)
	}

	return false
}


/** Fold closed arithmetic without evaluating user code or changing signed zero. */
export function foldLiteral(node: ts.Expression): ts.Expression {
	node = Packer.unwrapExpression(node)
	
	if (ts.isConditionalExpression(node)) {
		let test = Packer.unwrapExpression(node.condition)
		if (test.kind === ts.SyntaxKind.TrueKeyword || test.kind === ts.SyntaxKind.FalseKeyword) {
			return foldLiteral(test.kind === ts.SyntaxKind.TrueKeyword ? node.whenTrue : node.whenFalse)
		}
	}

	if (!ts.isBinaryExpression(node)) {
		return node
	}

	let left = foldLiteral(node.left)
	let right = foldLiteral(node.right)
	let op = node.operatorToken.kind
	if (op === ts.SyntaxKind.PlusToken && ts.isStringLiteralLike(left) && ts.isStringLiteralLike(right)) {
		return transformContext.factory.createStringLiteral(left.text + right.text)
	}

	let a = numericValue(left)
	let b = numericValue(right)
	if (a === undefined || b === undefined) {
		return node
	}

	let result: number
	switch (op) {
		case ts.SyntaxKind.PlusToken:
			result = a + b
			break
		case ts.SyntaxKind.MinusToken:
			result = a - b
			break
		case ts.SyntaxKind.AsteriskToken:
			result = a * b
			break
		case ts.SyntaxKind.SlashToken:
			result = a / b
			break
		case ts.SyntaxKind.PercentToken:
			result = a % b
			break
		default:
			return node
	}

	return Number.isFinite(result) && !Object.is(result, -0) ? Packer.createNumeric(result) : node
}


/** Numeric signs are separate nodes in the TypeScript syntax tree. */
function numericValue(node: ts.Expression): number | undefined {
	if (ts.isNumericLiteral(node)) {
		return Number(node.text)
	}
	else if (ts.isPrefixUnaryExpression(node) && ts.isNumericLiteral(node.operand)
		&& node.operator === ts.SyntaxKind.MinusToken) {
		return -Number(node.operand.text)
	}

	return undefined
}
