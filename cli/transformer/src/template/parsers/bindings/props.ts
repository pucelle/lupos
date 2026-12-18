import ts from 'typescript'
import {Interpolator, transformContext} from '../../../core'
import {TrackingAreaTree, TrackingAreaTypeMask} from '../../../lupos'
import {TemplateSlotPlaceholder} from '../../../lupos-ts-module'
import {isStaticLiteral, fixedEntries} from '../../expression'
import {getExplicitProperties, trackMembersOf} from '../../props'
import {BindingBase} from './base'


/** A bag updates like a property, with a disabled guard supplying a null bag. */
export class PropsBinding extends BindingBase {

	override preInit() {
		if (TemplateSlotPlaceholder.isComponent(this.node.tagName!)) {
			this.tree.refAsComponent(this.node)
		}

		// Keep the original values until all previously owned keys have been restored.
		this.withQueryToken = false
		super.preInit()
	}

	/** Observe key changes without evaluating a disabled bag. */
	protected override initParameters() {
		super.initParameters()

		let bag = this.parameterList?.[this.prefix === '?:' ? 1 : 0]
		if (bag) {
			if (this.prefix === '?:') {
				TrackingAreaTree.specifyType(bag,
					TrackingAreaTypeMask.ConditionalContent | TrackingAreaTypeMask.TemplateExpression
				)
			}
			trackMembersOf(bag)
		}
	}

	/** An unchanged object identity can still carry additions, mutations and deletions. */
	protected override initLatestVariableNames() {}

	/** Component tags receive their inputs directly. Native tags use the attached element. */
	protected override constructorArguments() {
		let factory = transformContext.factory
		let target = this.tree.getRefedComponentName(this.node) ?? this.slot.getRefedNodeName()
		let args: ts.Expression[] = [factory.createIdentifier(target)]
		let excluded = getExplicitProperties(this.node)

		if (excluded.length) {
			args.push(factory.createArrayLiteralExpression(excluded.map(key => factory.createStringLiteral(key))))
		}

		return args
	}

	/** A closed guarded literal belongs to this instance and can be reused across activations. */
	private constantBag?: ts.Identifier

	override outputInit() {
		let init = super.outputInit()
		let bag = this.parameterList?.[1]
		if (this.prefix === '?:' && bag && isStaticLiteral(bag, true) && fixedEntries(bag)) {
			let name = this.tree.makeUniqueBindingName()
			this.constantBag = transformContext.factory.createIdentifier(name)
			init.push(this.slot.createVariableAssignment(name, bag))
		}

		return init
	}

	/** Lower the guard at the original expression site to keep narrowing and lazy evaluation. */
	override outputUpdate() {
		if (this.prefix !== '?:' || this.parameterList?.length !== 2) {
			return super.outputUpdate()
		}

		let factory = transformContext.factory
		let [guard, bag] = this.parameterList.map(node => Interpolator.outputSelfUnique(node) as ts.Expression)
		let input = this.constantBag
			? factory.createConditionalExpression(this.slot.outputCustomValue(guard), undefined, this.constantBag, undefined, factory.createNull())
			: this.slot.outputCustomValue(factory.createConditionalExpression(guard, undefined, bag, undefined, factory.createNull()))
		let binding = factory.createIdentifier(this.bindingVariableName)
		let update = factory.createCallExpression(factory.createPropertyAccessExpression(binding, 'update'), undefined, [input])

		// Conditional refs must release the binding while its bag is inactive.
		if (this.refBindingVariableName) {
			let ref = factory.createIdentifier(this.refBindingVariableName)
			let target = factory.createConditionalExpression(input, undefined, binding, undefined, factory.createNull())
			let publish = factory.createCallExpression(factory.createPropertyAccessExpression(ref, 'setRefValue'), undefined, [target])
			
			return factory.createComma(update, publish)
		}

		return update
	}
}
