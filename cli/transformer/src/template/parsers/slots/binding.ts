import {FixedBinding} from '../bindings/fixed'
import {SlotParserBase} from './base'
import {BindingBase, ClassBinding, PropsBinding, RefBinding, StyleBinding} from '../bindings'
import {HTMLAttribute} from '../../../lupos-ts-module'


type BindingConstructor = new (slot: BindingSlotParser) => BindingBase

/** Specialized binding parsers, falling back to the custom binding parser. */
const BINDING_BY_NAME: Record<string, BindingConstructor> = {
	ref: RefBinding,
	props: PropsBinding,
	class: ClassBinding,
	style: StyleBinding,
}


export class BindingSlotParser extends SlotParserBase {

	declare attr: HTMLAttribute
	declare name: string
	declare prefix: string
	declare modifiers: string[]

	/** To process output via binding type. */
	private binding!: BindingBase | FixedBinding

	override preInit() {
		let fixed = FixedBinding.create(this)
		if (fixed) {
			this.binding = fixed
			return
		}

		let Binding = BINDING_BY_NAME[this.name] ?? BindingBase
		let binding = new Binding(this)

		this.asLazyCallback = binding.asLazyCallback
		this.binding = binding
		binding.preInit()
	}

	override postInit() {
		if (this.binding instanceof BindingBase) {
			this.binding.postInit()
		}
	}

	/** A readonly bag reference can still have mutable properties. */
	override shouldUpdateDynamically() {
		return super.shouldUpdateDynamically()
			|| this.binding instanceof PropsBinding && !!this.valueIndices
				&& this.template.values.isElementsMutableAt(this.valueIndices[0])
	}

	override outputInit() {
		return this.binding instanceof BindingBase ? this.binding.outputInit() : []
	}

	override outputUpdate() {
		return this.binding.outputUpdate()
	}
}
