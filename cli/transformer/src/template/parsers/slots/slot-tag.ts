import {SlotParserBase} from './base'
import {transformContext} from '../../../core'


export class SlotTagSlotParser extends SlotParserBase {

	/** Lifecycle part for this slot's placement. */
	private slotVariableName!: string

	override preInit() {
		this.slotVariableName = this.makeSlotName()
	}

	override outputMoreInit() {
		let nodeName = this.getRefedNodeName()

		// `$context.$applyRestSlotNodes($node_0)`
		let placement = transformContext.factory.createCallExpression(
			transformContext.factory.createPropertyAccessExpression(
				this.tree.createContextIdentifier(),
				transformContext.factory.createIdentifier('$applyRestSlotNodes')
			),
			undefined,
			[
				transformContext.factory.createIdentifier(nodeName)
			]
		)

		return this.createVariableAssignment(this.slotVariableName, placement)
	}

	override outputUpdate() {
		return []
	}
}
