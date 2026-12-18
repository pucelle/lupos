import type {CompiledTemplateResult, TemplateSlot} from '../template'
import {BlockTemplate, CacheableKeyedBlock} from './keyed'


/** Cache conditional branches by their hoisted maker. */
export class CacheBlock<R extends CompiledTemplateResult<unknown>, T extends BlockTemplate<R>> {

	/** Slot shared by all alternatives. */
	readonly slot: TemplateSlot<R, T>

	/** Branches follow the same replacement rules as an explicitly keyed block. */
	private keyed: CacheableKeyedBlock<R, T>

	constructor(slot: TemplateSlot<R, T>) {
		this.slot = slot
		this.keyed = new CacheableKeyedBlock(slot)
	}

	/** Empty output detaches the branch without dropping its state. */
	update(result: R | null | undefined) {
		this.keyed.update(result?.maker, result)
	}

	/** Release all alternatives on permanent removal. */
	dispose() {
		this.keyed.dispose()
	}
}


export {CacheBlock as CacheableIfBlock, CacheBlock as CacheableSwitchBlock}
