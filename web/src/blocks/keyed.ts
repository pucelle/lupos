import type {CompiledTemplateResult, TemplateSlot} from '../template'


/** Host-owned bindings can be released when the block permanently discards an instance. */
export interface BlockTemplate<R> {

	/** Validate both maker and context on every cache hit. */
	canUpdateBy(result: R): boolean

	/** DOM instances are recycled by the slot. Paint instances also own disposable parts. */
	dispose?(): void
}


/** Retain one instance while the explicit key remains unchanged. */
export class KeyedBlock<R extends CompiledTemplateResult<unknown>, T extends BlockTemplate<R>, K = unknown> {

	/** Physical placement and host-specific initialization. */
	readonly slot: TemplateSlot<R, T>

	/** Last successful key and template. */
	private key?: K
	private template: T | null = null

	constructor(slot: TemplateSlot<R, T>) {
		this.slot = slot
	}

	/** Select first and commit the cache only after the host update succeeds. */
	update(key: K, result: R | null | undefined) {
		let previous = this.lookup(key)
		let template = result && previous?.canUpdateBy(result) ? previous : null

		if (result && !template) {
			template = this.slot.makeTemplate(result.maker, result.context)
		}

		try {
			this.slot.updateExternalTemplate(template, result?.values ?? [])
		}
		catch (error) {
			if (template !== previous) {
				template?.dispose?.()
			}
			throw error
		}

		this.retain(key, template)
	}

	/** Only the active key is retained without caching. */
	protected lookup(key: K): T | null {
		return key === this.key ? this.template : null
	}

	/** Discard the old instance after the host has replaced its nodes. */
	protected retain(key: K, template: T | null) {
		if (this.template !== template) {
			this.template?.dispose?.()
		}

		this.key = key
		this.template = template
	}

	/** Release the owning template's retained state. */
	dispose() {
		this.template?.dispose?.()
		this.template = null
		this.key = undefined
	}
}


/** Keep inactive branches available for later reattachment. */
export class CacheableKeyedBlock<R extends CompiledTemplateResult<unknown>, T extends BlockTemplate<R>>
	extends KeyedBlock<R, T>
{

	/** Keys refer to the most recent compatible template. */
	private templates = new Map<unknown, T>()

	protected override lookup(key: unknown): T | null {
		return this.templates.get(key) ?? null
	}

	protected override retain(key: unknown, template: T | null) {
		if (template && this.templates.get(key) !== template) {
			this.templates.get(key)?.dispose?.()
			this.templates.set(key, template)
		}
	}

	override dispose() {
		for (let template of this.templates.values()) {
			template.dispose?.()
		}
		this.templates.clear()
	}
}


/** Cache by object identity without keeping the keys alive. The host owns disconnection. */
export class WeakCacheableKeyedBlock<R extends CompiledTemplateResult<unknown>, T extends BlockTemplate<R>>
	extends KeyedBlock<R, T, object>
{

	/** Weak keys allow unused templates to be collected. */
	private templates = new WeakMap<object, T>()

	protected override lookup(key: object): T | null {
		return this.templates.get(key) ?? null
	}

	protected override retain(key: object, template: T | null) {
		if (template) {
			this.templates.set(key, template)
		}
	}

	override dispose() {
		this.templates = new WeakMap()
	}
}
