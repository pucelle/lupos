import ts from 'typescript'
import {SlotParserBase} from './base'
import {Modifier, transformContext} from '../../../core'
import {requiresEventHost, TemplateSlotPlaceholder} from '../../../lupos-ts-module'
import {PartType} from '../tree'


export class EventSlotParser extends SlotParserBase {

	/** Event Name. */
	declare name: string

	/** Whether output update content as a lazy callback. */
	override asLazyCallback: boolean = true

	/** For `@@comEvent`. */
	private forceComponentTargetType: boolean = false

	/** $latest_0 */
	private latestVariableNames: (string | null)[] | null = null


	/** Indicates whether attach to target component or element. */
	private targetType: 'component' | 'element' = 'element'

	override preInit() {
		if (this.prefix === '@@') {
			this.forceComponentTargetType = TemplateSlotPlaceholder.isComponent(this.node.tagName!)
		}

		// Will try to turn event handler to be static handler.
		if (this.isAnyValueCantTransfer()) {
			this.latestVariableNames = this.makeGroupOfLatestNames()
		}

		this.targetType = this.checkTargetType()

		if (this.targetType === 'component') {
			this.refAsComponent()
		}
		else {
			let group = this.tree.eventGroups.get(this.node)
			if (!group) {
				group = {name: this.tree.makeUniqueBindingName(), slots: []}
				this.tree.eventGroups.set(this.node, group)
				if (!this.onDynamicComponent) {
					this.tree.addPart(group.name, this.node, PartType.Binding)
				}
			}

			group.slots.push(this)
		}
	}

	private checkTargetType(): 'component' | 'element' {
		if (this.forceComponentTargetType) {
			return 'component'
		}

		// A native listener targets the host even when the component emits the same event.
		if (requiresEventHost(this.modifiers)) {
			return 'element'
		}

		let classDeclarations = [...this.template.resolveComponentDeclarations(this.node.tagName!)]
		if (classDeclarations.length === 0) {
			return 'element'
		}

		for (let classDecl of classDeclarations) {
			let interfaceDecls = transformContext.helper.symbol.resolveSpecifiedTypeParameter(classDecl, 'EventFirer', 0)
			
			for (let decl of interfaceDecls) {
				for (let member of decl.members) {
					if (!member.name) {
						continue
					}

					if (transformContext.helper.getText(member.name) === this.name) {
						return 'component'
					}
				}
			}
		}

		return	'element'
	}

	override outputMoreInit() {
		if (this.targetType === 'component') {
			return this.outputComponentInit()
		}
		else {
			return this.outputEventsInit()
		}
	}

	private outputComponentInit() {
		let comVariableName = this.tree.getRefedComponentName(this.node)!

		// $com_0.on('comEventName', (...args) => {$latest_0.call($context, ...args)})
		if (this.latestVariableNames) {
			return transformContext.factory.createCallExpression(
				transformContext.factory.createPropertyAccessExpression(
					transformContext.factory.createIdentifier(comVariableName),
					transformContext.factory.createIdentifier('on')
				),
				undefined,
				[
					transformContext.factory.createStringLiteral(this.name),
					this.outputLatestHandler()
				]
			)
		}

		// $com_0.on('comEventName', eventHandler, $context)
		else {
			return transformContext.factory.createCallExpression(
				transformContext.factory.createPropertyAccessExpression(
					transformContext.factory.createIdentifier(comVariableName),
					transformContext.factory.createIdentifier('on')
				),
				undefined,
				[
					transformContext.factory.createStringLiteral(this.name),
					this.outputValue().joint,
					this.tree.createContextIdentifier()
				]
			)
		}
	}

	private outputLatestHandler(): ts.ArrowFunction {

		// (...args) => {$latest_0.call($context, ...args)}
		return transformContext.factory.createArrowFunction(
			undefined,
			undefined,
			[transformContext.factory.createParameterDeclaration(
				undefined,
				transformContext.factory.createToken(ts.SyntaxKind.DotDotDotToken),
				transformContext.factory.createIdentifier('args'),
				undefined,
				undefined,
				undefined
			)],
			undefined,
			transformContext.factory.createToken(ts.SyntaxKind.EqualsGreaterThanToken),
			transformContext.factory.createBlock(
				[transformContext.factory.createExpressionStatement(transformContext.factory.createCallExpression(
					transformContext.factory.createPropertyAccessExpression(
						transformContext.factory.createIdentifier(this.latestVariableNames![0]!),
						transformContext.factory.createIdentifier('call')
					),
					undefined,
					[
						this.tree.createContextIdentifier(),
						transformContext.factory.createSpreadElement(transformContext.factory.createIdentifier('args'))
					]
				))],
				true
			)
		)
	}

	/** Emit the complete group at the first DOM event, leaving component events separate. */
	private outputEventsInit() {
		let group = this.tree.eventGroups.get(this.node)!
		if (group.slots[0] !== this) {
			return []
		}

		Modifier.addImport('Events', 'lupos.html')

		let factory = transformContext.factory
		let entries = group.slots.flatMap(slot => slot.outputEntry())
		let binding = factory.createNewExpression(factory.createIdentifier('Events'), undefined, [
			factory.createIdentifier(this.getRefedNodeName()),
			this.tree.createContextIdentifier(),
			factory.createArrayLiteralExpression(entries),
		])

		return this.createVariableAssignment(group.name, binding, false)
	}

	/** Keep transferred methods direct and dynamic values behind the existing latest callback. */
	private outputEntry(): ts.Expression[] {
		let factory = transformContext.factory
		let entries: ts.Expression[] = [
			factory.createStringLiteral(this.name),
			this.latestVariableNames ? this.outputLatestHandler() : this.outputValue().joint,
		]

		if (this.modifiers?.length) {
			entries.push(factory.createArrayLiteralExpression(this.modifiers.map(name => factory.createStringLiteral(name))))
		}
		
		return entries
	}

	override outputUpdate() {
		if (this.latestVariableNames) {
			return transformContext.factory.createBinaryExpression(
				transformContext.factory.createIdentifier(this.latestVariableNames[0]!),
				transformContext.factory.createToken(ts.SyntaxKind.EqualsToken),
				this.outputValue().joint
			)
		}

		return []
	}
}
