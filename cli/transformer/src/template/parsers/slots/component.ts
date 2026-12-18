import ts from 'typescript'
import {SlotParserBase} from './base'
import {VariableNames} from '../variable-names'
import {getComponentHash} from '../../../lupos.html/hydration-hash'
import {Modifier, DeclarationScopeTree, transformContext} from '../../../core'


export class ComponentSlotParser extends SlotParserBase {

	/** Nodes parameters for `new SlotRange(...)` */
	private slotRangeNodesGetter: (() => ts.Expression[]) | null = null

	override preInit() {
		let comName = this.node.tagName!
		this.refAsComponent()

		let decl = DeclarationScopeTree.getReferenceByName(comName, this.template.node)
		if (decl) {
			let component = resolveStaticConstructor(decl)
			if (component) {
				this.node.hydrationHash = getComponentHash(component, transformContext.program)
			}

			// Limit closest scope by referenced declaration.
			this.template.addRefedDeclaration(decl)

			// Avoid been removed by typescript compiler.
			if (ts.isImportSpecifier(decl) || ts.isImportClause(decl)) {
				Modifier.persistImport(decl)
			}
		}
	}

	override postInit() {
		let hasRestSlotContentExisted = this.node.children.length > 0

		if (hasRestSlotContentExisted) {
			this.slotRangeNodesGetter = this.prepareNodesSlotRangeNodes()
		}
	}

	override outputInit() {
		let nodeName = this.getRefedNodeName()
		let comName = this.node.tagName!
		let comVariableName = this.getRefedComponentName()!

		// `let $com_0 = new Com($node_0)`, after component node has been referenced.
		let comInit = this.createVariableAssignment(
			comVariableName,
			transformContext.factory.createNewExpression(
				transformContext.factory.createIdentifier(comName),
				undefined,
				[
					transformContext.factory.createIdentifier(nodeName)
				]
			)
		)

		if (!this.node.hydrationHash) {
			return [this.matchRuntimeComponent(nodeName, comName), comInit]
		}

		return comInit
	}

	/** A runtime-selected named constructor needs the same hydration check as a dynamic tag. */
	private matchRuntimeComponent(nodeName: string, comName: string) {
		let factory = transformContext.factory
		Modifier.addImport('matchDynamicComponent', 'lupos.html')

		let range: ts.Expression = factory.createNull()
		if (this.slotRangeNodesGetter) {
			Modifier.addImport('SlotRange', 'lupos.html')
			range = factory.createNewExpression(factory.createIdentifier('SlotRange'), undefined, this.slotRangeNodesGetter())
		}

		let node = factory.createIdentifier(nodeName)
		let match = factory.createCallExpression(factory.createIdentifier('matchDynamicComponent'), undefined, [
			node, factory.createIdentifier(comName), range,
		])

		return factory.createIfStatement(
			factory.createIdentifier(VariableNames.HYDRATES),
			factory.createBlock([factory.createExpressionStatement(factory.createAssignment(node, match))], true)
		)
	}

	override outputMoreInit() {
		let hasRestSlotContentExisted = this.node.children.length > 0

		// $com_0.$setRestSlotNodes(startNode, endNode)
		if (hasRestSlotContentExisted) {
			let comVariableName = this.getRefedComponentName()!
			let contentRangeNodes = this.slotRangeNodesGetter!()

			return transformContext.factory.createCallExpression(
				transformContext.factory.createPropertyAccessExpression(
					transformContext.factory.createIdentifier(comVariableName),
					transformContext.factory.createIdentifier('$setRestSlotRangeNodes')
				),
				undefined,
				contentRangeNodes
			)  
		}

		return []
	}
}


/** Follow value aliases only. A constructor type can describe more than one runtime class. */
function resolveStaticConstructor(reference: ts.Node): ts.ClassDeclaration | undefined {
	let {symbol} = transformContext.helper
	let seen = new Set<ts.Node>()
	let node: ts.Node | undefined = reference

	while (node && !seen.has(node)) {
		seen.add(node)
		if (ts.isClassDeclaration(node)) {
			return node
		}

		if (ts.isVariableDeclaration(node)) {
			if (!(node.parent.flags & ts.NodeFlags.Const) || !ts.isIdentifier(node.name) || !node.initializer) {
				return undefined
			}

			node = node.initializer
		}
		else if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)
			|| ts.isSatisfiesExpression(node) || ts.isNonNullExpression(node)
		) {
			node = node.expression
		}
		else if (ts.isImportClause(node) || ts.isImportSpecifier(node)
			|| ts.isIdentifier(node) || ts.isPropertyAccessExpression(node)
		) {
			node = symbol.resolveSymbol(node, true)?.valueDeclaration
		}
		else {
			return undefined
		}
	}

	return undefined
}
