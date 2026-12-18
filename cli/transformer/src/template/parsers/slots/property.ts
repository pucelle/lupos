import ts from 'typescript'
import {SlotParserBase} from './base'
import {canReuseValue} from '../../expression'
import {componentDeclarations, componentMember, isPlainInput, notifyInputs, tracksBackingField} from '../../component-input'
import {Hashing, Packer, transformContext} from '../../../core'
import {TemplateSlotPlaceholder} from '../../../lupos-ts-module'


export class PropertySlotParser extends SlotParserBase {

	/** Property Name. */
	declare name: string

	/** $latest_0 */
	private latestVariableNames: (string | null)[] | null = null

	/** Indicates whether attach to target component or element. */
	private targetType?: 'component' | 'element' | 'field' | 'accessor'

	/** Adjacent writes sharing the same render input and comparison. */
	private additionalNames: string[] = []

	/** Only ordinary fields on a known component can share a notification. */
	appendProperty(next: PropertySlotParser): boolean {
		if (this.node !== next.node || this.strings || next.strings || !this.latestVariableNames
			|| this.onDynamicComponent || this.additionalNames.includes(next.name) || this.name === next.name
		) {
			return false
		}

		if (TemplateSlotPlaceholder.isComponent(this.node.tagName!)
			&& (this.targetType !== 'field' || next.checkTargetType() !== 'field')
		) {
			return false
		}

		let first = this.getFirstRawValueNode()
		let other = next.getFirstRawValueNode()
		if (!first || !other || !canReuseValue(first) || !canReuseValue(other)
			|| Hashing.hashNode(first).key !== Hashing.hashNode(other).key) {
			return false
		}

		this.additionalNames.push(next.name)
		return true
	}

	override preInit() {
		if (this.isAnyValueCantTransfer()) {
			this.latestVariableNames = this.makeGroupOfLatestNames()
		}

		if (this.checkTargetType() !== 'element') {
			this.refAsComponent()
		}
	}

	/** Resolve once, including when the preceding slot checks this input before preInit. */
	private checkTargetType() {
		if (this.targetType) {
			return this.targetType
		}

		let tag = this.node.tagName!
		let declarations = componentDeclarations(this.template, tag)
		let members = declarations.map(decl => componentMember(decl, this.name))

		if (!members.some(Boolean) && !(this.prefix === '..' && TemplateSlotPlaceholder.isComponent(tag))) {
			this.targetType = 'element'
		}
		else if (!this.onDynamicComponent && members.length === 1 && isPlainInput(members[0])) {
			this.targetType = 'field'
		}
		else if (!this.onDynamicComponent && members.length === 1 && tracksBackingField(members[0])) {
			this.targetType = 'accessor'
		}
		else {
			this.targetType = 'component'
		}

		return this.targetType
	}

	/** Invalidate the previous instance's comparison when a dynamic constructor changes. */
	override outputInit() {
		let latest = this.latestVariableNames?.find(name => name !== null)
		
		if (this.onDynamicComponent && latest) {
			let index = TemplateSlotPlaceholder.getUniqueSlotIndex(this.node.tagName!)!
			if (!this.template.values.isTransferableAt(index)) {
				let factory = transformContext.factory

				// A fresh sentinel also forces an initial assignment of undefined.
				return factory.createAssignment(factory.createIdentifier(latest), factory.createObjectLiteralExpression())
			}
		}

		return []
	}

	override outputUpdate() {
		let target: ts.Identifier
		let comVariableName = this.getRefedComponentName()!

		// $com_0
		if (this.targetType !== 'element') {
			target = transformContext.factory.createIdentifier(comVariableName)
		}

		// $node_0
		else {
			target = transformContext.factory.createIdentifier(this.getRefedNodeName())
		}

		// $values[0]
		let value = this.outputValue()
		let names = [this.name, ...this.additionalNames]
		
		let shouldTrackSet = (this.targetType === 'component' || this.targetType === 'field')
			&& this.shouldUpdateDynamically()
		let setTracking = shouldTrackSet ? [notifyInputs(target, names)] : []

		// if ($latest_0 !== $values[0]) {
		//   target[propertyName] = $values[0]
		//   $latest_0 = $values[0]
		// }
		if (this.latestVariableNames) {
			return transformContext.factory.createIfStatement(
				this.outputLatestComparison(this.latestVariableNames, value.valueNodes),
				transformContext.factory.createBlock(
					[
						...names.map(name => {
							let f = transformContext.factory
							let property = f.createPropertyAccessExpression(target, name)
							return f.createExpressionStatement(f.createAssignment(property, value.joint))
						}),
						...this.outputLatestAssignments(this.latestVariableNames, value.valueNodes),
						...Packer.toStatements(setTracking),
					],
					true
				),
				undefined
			)
		}

		// target[propertyName] = $values[0]
		else {
			let assignment = transformContext.factory.createBinaryExpression(
				transformContext.factory.createPropertyAccessExpression(
					target,
					transformContext.factory.createIdentifier(this.name)
				),
				transformContext.factory.createToken(ts.SyntaxKind.EqualsToken),
				value.joint
			)

			return setTracking.length > 0
				? Packer.bundleBinaryExpressions([assignment, ...setTracking], ts.SyntaxKind.CommaToken)
				: assignment
		}
	}
}
