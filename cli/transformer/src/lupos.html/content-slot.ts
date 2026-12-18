import ts from 'typescript'
import {getComponentHash} from './hydration-hash'
import {defineVisitor, Modifier, transformContext} from '../core'
import {identifyTemplateContentType} from '../lupos-ts-module'
import {SlotContentType} from '../enums'


defineVisitor(ts.SyntaxKind.ClassDeclaration, function(node: ts.ClassDeclaration) {

	let hash = getComponentHash(node, transformContext.program)
	if (!hash) {
		return
	}

	let hydrationHash = transformContext.factory.createPropertyDeclaration(
		[transformContext.factory.createToken(ts.SyntaxKind.StaticKeyword)],
		'HydrationHash',
		undefined,
		undefined,
		transformContext.factory.createStringLiteral(hash)
	)
	Modifier.addClassMember(node, hydrationHash, true)

	// Must not specify `ContentSlotType: ...` itself.
	let contentSlotProperty = transformContext.helper.class.getProperty(node, 'ContentSlotType', false)
	if (contentSlotProperty && contentSlotProperty.modifiers?.some(m => m.kind === ts.SyntaxKind.StaticKeyword)) {
		return
	}

	// Must specify `render(): ...`
	let renderMethod = transformContext.helper.class.getMethod(node, 'render', false)
	if (!renderMethod) {
		return
	}

	let renderType = transformContext.helper.types.getReturnTypeOfSignature(renderMethod)
	if (!renderType) {
		return
	}

	let kind = identifyTemplateContentType(transformContext.helper, renderType, 'html')
	let slotType = kind ? SlotContentType[kind] : null

	// Add a property `static SlotContentType = SlotContentType.xxx`.
	if (slotType !== null) {
		let property = transformContext.factory.createPropertyDeclaration(
			[
				transformContext.factory.createToken(ts.SyntaxKind.StaticKeyword)
			],
			transformContext.factory.createIdentifier('SlotContentType'),
			undefined,
			undefined,
			transformContext.factory.createNumericLiteral(slotType)
		)

		Modifier.addClassMember(node, property, true)
	}
})
