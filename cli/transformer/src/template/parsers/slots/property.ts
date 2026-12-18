import ts from 'typescript'
import {SlotParserBase} from './base'
import {canReuseValue} from '../../expression'
import {Hashing, Modifier, Packer, transformContext} from '../../../core'
import {TemplateSlotPlaceholder} from '../../../lupos-ts-module'


export class PropertySlotParser extends SlotParserBase {

	/** Property Name. */
	declare name: string

	/** For `..comProperty`. */
	private forceComponentTargetType: boolean = false

	/** $latest_0 */
	private latestVariableNames: (string | null)[] | null = null

	/** Indicates whether attach to target component or element. */
	private targetType: 'component' | 'element' = 'element'

	/** Adjacent native writes sharing the same render input and comparison. */
	private additionalNames: string[] = []

	/** Keep component notifications and dynamic constructor invalidation independent. */
	appendProperty(next: PropertySlotParser): boolean {
		if (this.node !== next.node || this.strings || next.strings || !this.latestVariableNames
			|| this.onDynamicComponent || TemplateSlotPlaceholder.isComponent(this.node.tagName!)) {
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
		if (this.prefix === '..') {
			this.forceComponentTargetType = TemplateSlotPlaceholder.isComponent(this.node.tagName!)
		}

		if (this.isAnyValueCantTransfer()) {
			this.latestVariableNames = this.makeGroupOfLatestNames()
		}

		this.targetType = this.checkTargetType()

		if (this.targetType === 'component') {
			this.refAsComponent()
		}
	}

	private checkTargetType(): 'component' | 'element' {
		if (this.forceComponentTargetType) {
			return 'component'
		}

		let classDeclarations = [...this.template.resolveComponentDeclarations(this.node.tagName!)]
		if (classDeclarations.length === 0) {
			return 'element'
		}

		for (let classDecl of classDeclarations) {
			let interfaceAndClassDecls = transformContext.helper.symbol.resolveChainedObjectLike(classDecl)

			for (let decl of interfaceAndClassDecls) {
				for (let member of decl.members) {
					if (!member.name) {
						continue
					}

					if (transformContext.helper.getFullText(member.name) === this.name) {
						return 'component'
					}
				}
			}
		}

		return 'element'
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
		if (this.targetType === 'component') {
			target = transformContext.factory.createIdentifier(comVariableName)
		}

		// $node_0
		else {
			target = transformContext.factory.createIdentifier(this.getRefedNodeName())
		}

		// $values[0]
		let value = this.outputValue()
		let shouldTrackSet = this.targetType === 'component' && this.shouldUpdateDynamically()

		if (shouldTrackSet) {
			Modifier.addImport('trackSet', 'lupos')
		}

		// trackSet($com_0, property)
		let setTracking = shouldTrackSet
			? [transformContext.factory.createCallExpression(
				transformContext.factory.createIdentifier("trackSet"),
				undefined,
				[
					transformContext.factory.createIdentifier(this.getRefedComponentName()!),
					transformContext.factory.createStringLiteral(this.name),
				]
			)]
			: []

		// if ($latest_0 !== $values[0]) {
		//   target[propertyName] = $values[0]
		//   $latest_0 = $values[0]
		// }
		if (this.latestVariableNames) {
			return transformContext.factory.createIfStatement(
				this.outputLatestComparison(this.latestVariableNames, value.valueNodes),
				transformContext.factory.createBlock(
					[
						...[this.name, ...this.additionalNames].map(name => {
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

	outputSetTracking(): {name: string, property: string}[] {
		if (this.targetType === 'component') {
			return [{
				name: this.getRefedComponentName()!,
				property: this.name,
			}]
		}
		else {
			return []
		}
	}
}
