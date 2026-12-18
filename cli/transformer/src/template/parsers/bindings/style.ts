import ts = require('typescript')
import {Packer, transformContext} from '../../../core'
import {BindingBase, BindingUpdateCallWith} from './base'


export class StyleBinding extends BindingBase {
	
	protected override patchCallMethodAndValues(callWith: BindingUpdateCallWith): BindingUpdateCallWith {
		let value = callWith.values[0]

		if (this.modifiers.length > 0) {
			value = formatStyleValue(value, this.modifiers[1])
			return {
				method: 'updateObject',
				values: [transformContext.factory.createObjectLiteralExpression(
					[transformContext.factory.createPropertyAssignment(
						Packer.createPropertyName(this.modifiers[0]),
						value
					)],
					false
				)],
			}
		}

		if (!this.slot.hasValueIndex()) {
			return {
				method: 'updateString',
				values: [value],
			}
		}

		let slotNode = this.slot.getFirstRawValueNode()
		let slotNodeType = slotNode ? transformContext.helper.types.typeOf(slotNode) : null

		if (this.slot.hasString() || transformContext.helper.types.isValueType(slotNodeType!)) {
			return {
				method: 'updateString',
				values: [value],
			}
		}
		else if (transformContext.helper.types.isObjectType(slotNodeType!)) {
			return {
				method: 'updateObject',
				values: [value],
			}
		}

		return callWith
	}
}


/** Convert the unit shorthand before either direct or binding-based style updates. */
export function formatStyleValue(value: ts.Expression, unit?: string) {
	let f = transformContext.factory
	if (unit === 'url') {
		return f.createAdd(f.createAdd(f.createStringLiteral('url('), value), f.createStringLiteral(')'))
	}
	else if (unit && /^\w+$/.test(unit)) {
		return f.createAdd(value, f.createStringLiteral(unit === 'percent' ? '%' : unit))
	}
	else {
		return value
	}
}
