import ts from 'typescript'
import {componentDeclarations, hasComponentEvent} from '../../component-input'
import {emitEventModifiers, emitHandlerAssignment} from '../../event-modifiers'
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

	/** The stable listener for a callback that can change on each update. */
	private binding?: ts.Identifier

	/** The current callback when several replaceable listeners share an element. */
	private latest?: ts.Identifier

	/** Indicates whether attach to target component or element. */
	private targetType: 'component' | 'element' = 'element'

	override preInit() {
		if (this.prefix === '@@') {
			this.forceComponentTargetType = TemplateSlotPlaceholder.isComponent(this.node.tagName!)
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

		let declarations = componentDeclarations(this.template, this.node.tagName!)
		return declarations.some(decl => hasComponentEvent(decl, this.name)) ? 'component' : 'element'
	}

	override outputMoreInit() {
		if (this.targetType === 'component') {
			return this.outputComponentInit()
		}
		else {
			return this.outputEventsInit()
		}
	}

	/** Prepares a stable listener before the host registers it. */
	private prepareBinding() {
		Modifier.addImport('EventBinding', 'lupos.html')

		let factory = transformContext.factory
		let name = this.tree.makeUniqueBindingName()

		let init = factory.createNewExpression(factory.createIdentifier('EventBinding'), undefined, [
			this.tree.createContextIdentifier(),
		])

		this.tree.declareVariable(name, init)
		this.binding = factory.createIdentifier(name)
	}

	/** Emits a single registration per component instance, even when the callback changes. */
	private outputComponentInit() {
		let factory = transformContext.factory
		let component = this.tree.getRefedComponentName(this.node)!
		let method = this.modifiers?.includes('once') ? 'once' : 'on'

		if (this.isAnyValueCantTransfer()) {
			this.prepareBinding()
		}

		let args = this.binding
			? [factory.createPropertyAccessExpression(this.binding, 'handle'), this.binding]
			: [this.outputValue().joint, this.tree.createContextIdentifier()]

		return factory.createCallExpression(
			factory.createPropertyAccessExpression(factory.createIdentifier(component), method),
			undefined,
			[factory.createStringLiteral(this.name), ...args]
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
		let dynamic = group.slots.filter(slot => slot.isAnyValueCantTransfer())

		// For multiple callbacks, local assignments avoid a property write on each binding.
		if (dynamic.length === 1) {
			dynamic[0].prepareBinding()
		}
		else {
			for (let slot of dynamic) {
				slot.latest = factory.createIdentifier(this.tree.makeUniqueLatestName())
			}
		}

		let entries = group.slots.flatMap(slot => slot.outputEntry())
		let binding = factory.createNewExpression(factory.createIdentifier('Events'), undefined, [
			factory.createIdentifier(this.getRefedNodeName()),
			this.tree.createContextIdentifier(),
			factory.createArrayLiteralExpression(entries),
		])

		return this.createVariableAssignment(group.name, binding, false)
	}

	/** Creates a group entry that calls a transferable method directly or uses the current callback. */
	private outputEntry(): ts.Expression[] {
		let factory = transformContext.factory

		return [
			factory.createStringLiteral(this.name),
			this.latest ? this.outputLocalHandler(this.latest) : this.binding ?? this.outputValue().joint,
			...emitEventModifiers(this.modifiers ?? [], 'html'),
		]
	}

	/** Creates a handler that forwards all DOM or gesture arguments to the current local callback. */
	private outputLocalHandler(latest: ts.Identifier) {
		let factory = transformContext.factory
		let rest = factory.createToken(ts.SyntaxKind.DotDotDotToken)
		let call = factory.createPropertyAccessChain(latest, factory.createToken(ts.SyntaxKind.QuestionDotToken), 'call')
		
		let invoke = factory.createCallChain(call, undefined, undefined, [
			this.tree.createContextIdentifier(),
			factory.createSpreadElement(factory.createIdentifier('args')),
		])

		return factory.createArrowFunction(
			undefined, undefined, [factory.createParameterDeclaration(undefined, rest, 'args')],
			undefined, undefined, invoke
		)
	}

	override outputUpdate() {
		if (this.latest) {
			return transformContext.factory.createAssignment(this.latest, this.outputValue().joint)
		}

		if (this.binding) {
			return emitHandlerAssignment(this.binding, this.outputValue().joint)
		}

		return []
	}
}
