import type {CompiledTemplateResult} from './template-result-compiled'


/** The first five values are also embedded in compiled HTML. */
export enum SlotContentType {
	TemplateResult = 0,
	TemplateResultList = 1,
	Text = 2,
	Node = 3,
	Promise = 4,
	NodeList = 5,
}


/** Operations needed by blocks that retain their own template instances. */
export interface TemplateSlot<R extends CompiledTemplateResult<unknown>, T> {

	/** A host may consume pending hydration nodes here. */
	makeTemplate(maker: R['maker'], context: R['context']): T

	/** Apply the inputs and synchronize the selected instance, or empty the slot. */
	updateExternalTemplate(template: T | null, values: R['values']): void
}
