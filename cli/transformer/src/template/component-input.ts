import ts from 'typescript'
import {defineSessionState, transformContext, transformSession} from '../core'
import type {TemplateBasis} from '../lupos-ts-module'
import {AccessGrouper, ObservedChecker} from '../lupos'


/** Template-local tags can be shadowed. Member and event names belong to their class. */
const getComponents = defineSessionState('ComponentResolution', () => ({
	tags: new Map<TemplateBasis, Map<string, ts.ClassDeclaration[]>>(),
	members: new Map<ts.ClassDeclaration, Map<string, ts.ClassElement | ts.TypeElement>>(),
	events: new Map<ts.ClassDeclaration, Set<string>>(),
}))


/** Resolve a static or dynamic tag once for all slots of a template. */
export function componentDeclarations(template: TemplateBasis, tag: string) {
	let {tags} = getComponents()
	let byName = tags.get(template)

	if (!byName) {
		byName = new Map()
		tags.set(template, byName)
	}

	let declarations = byName.get(tag)
	if (!declarations) {
		declarations = [...template.resolveComponentDeclarations(tag)]
		byName.set(tag, declarations)
	}

	return declarations
}


/** The nearest declaration wins, including an overriding setter hiding an inherited field. */
export function componentMember(declaration: ts.ClassDeclaration, name: string) {
	let {members} = getComponents()
	let byName = members.get(declaration)
	if (!byName) {
		let helper = transformContext.helper.objectLike
		byName = new Map()
		for (let member of helper.walkMembers(declaration, true)) {
			if (member.name) {
				let key = helper.getMemberName(member)
				if (!byName.has(key)) {
					byName.set(key, member)
				}
			}
		}

		members.set(declaration, byName)
	}

	return byName.get(name)
}


/** Collect the EventFirer keys once for all listeners targeting this component. */
export function hasComponentEvent(declaration: ts.ClassDeclaration, name: string) {
	let {events} = getComponents()
	let keys = events.get(declaration)

	if (!keys) {
		let helper = transformContext.helper
		keys = new Set()

		for (let decl of helper.symbol.resolveSpecifiedTypeParameter(declaration, 'EventFirer', 0)) {
			for (let member of decl.members) {
				if (member.name) {
					keys.add(helper.getText(member.name))
				}
			}
		}

		events.set(declaration, keys)
	}

	return keys.has(name)
}


/** Keep decorated, auto-accessor and declaration-only inputs on their existing paths. */
export function isPlainInput(member: ts.ClassElement | ts.TypeElement | undefined) {
	return !!member && ts.isPropertyDeclaration(member)
		&& !member.modifiers?.some(m => ts.isDecorator(m) || m.kind === ts.SyntaxKind.AccessorKeyword
			|| m.kind === ts.SyntaxKind.StaticKeyword || m.kind === ts.SyntaxKind.DeclareKeyword)
}


/** Only suppress a notification when both accessors track the same backing field in this compilation. */
export function tracksBackingField(member: ts.ClassElement | ts.TypeElement | undefined): boolean {
	if (!member || !ts.isAccessor(member) || !ts.isClassLike(member.parent)
		|| member.getSourceFile() !== transformSession.sourceFile
	) {
		return false
	}

	let getter: ts.GetAccessorDeclaration | undefined
	let setter: ts.SetAccessorDeclaration | undefined
	let helper = transformContext.helper.objectLike
	let name = helper.getMemberName(member)

	for (let other of member.parent.members) {
		if (ts.isAccessor(other) && helper.getMemberName(other) === name) {
			if (other.modifiers?.some(ts.isDecorator)) {
				return false
			}
			if (ts.isGetAccessorDeclaration(other)) {
				getter = other
			}
			else {
				setter = other
			}
		}
	}

	if (getter?.body?.statements.length !== 1 || setter?.body?.statements.length !== 1) {
		return false
	}

	let read = getter.body.statements[0]
	let write = setter.body.statements[0]
	let value = setter.parameters[0]?.name

	if (!ts.isReturnStatement(read) || !read.expression || !ts.isPropertyAccessExpression(read.expression)
		|| !ts.isExpressionStatement(write) || !ts.isBinaryExpression(write.expression)
		|| write.expression.operatorToken.kind !== ts.SyntaxKind.EqualsToken
		|| !ts.isPropertyAccessExpression(write.expression.left)
		|| !value || !ts.isIdentifier(value) || !ts.isIdentifier(write.expression.right)
		|| value.text !== write.expression.right.text
	) {
		return false
	}

	let from = read.expression
	let to = write.expression.left
	
	return from.expression.kind === ts.SyntaxKind.ThisKeyword && to.expression.kind === ts.SyntaxKind.ThisKeyword
		&& from.name.text === to.name.text && from.name.text !== name
		&& !!ObservedChecker.getSelfObserved(from) && !!ObservedChecker.getSelfObserved(to)
}


/** HTML and Paint use the same notification after all compatible writes. */
export function notifyInputs(target: ts.Identifier, names: string[]) {
	let keys = names.map(name => transformContext.factory.createStringLiteral(name))
	return AccessGrouper.createCall('set', target, keys)
}
