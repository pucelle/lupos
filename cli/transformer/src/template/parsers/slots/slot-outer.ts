import {SlotParserBase} from './base'
import {transformContext} from '../../../core'


/** Represents a `<slot>` declaration that places content supplied by the caller. */
export class SlotOutletParser extends SlotParserBase {

	/** Lifecycle part for this slot's placement. */
	private slotVariableName!: string

	override preInit() {
		this.slotVariableName = this.makeSlotName()
	}

	override outputMoreInit() {
		let nodeName = this.getRefedNodeName()

		// `$context.$project($node_0)`
		let placement = transformContext.factory.createCallExpression(
			transformContext.factory.createPropertyAccessExpression(
				this.tree.createContextIdentifier(),
				transformContext.factory.createIdentifier('$project')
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
