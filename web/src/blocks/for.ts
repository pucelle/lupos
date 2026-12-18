import {runTracked, trackGet} from '../observer'
import {getEditRecord} from '../structs'
import type {Updatable} from '../types'


/** Stable identity selector, or item identity for an unkeyed loop. */
export type ForBlockKey<T> = keyof T | ((item: T) => unknown) | null | undefined

/** Renderer evaluated under the owning loop's dependency tracker. */
export type ForBlockRenderFn<T, R> = (item: T, index: number) => R


/** Capture inputs and reconcile keys without taking ownership of the host's nodes or queue entry. */
export class ForBlock<T, R> {

	/** The actual component part or range marker owns the queue identity. */
	private owner: Updatable

	/** Original receiver of the item renderer. */
	private context: unknown

	/** HTML snapshots input immediately. Paint matches repeated unkeyed items by occurrence. */
	private policy: 'template' | 'occurrence'

	/** A snapshot or a live iterable depending on the host. */
	private data: Iterable<T> = []

	/** Renderer supplied before the queued update. */
	private renderFn!: ForBlockRenderFn<T, R>

	/** Current selector, independent of previously captured keys. */
	private key: ForBlockKey<T>

	/** Committed only after the host applies all rows successfully. */
	private oldKeys: readonly unknown[] = []

	constructor(owner: Updatable, context: unknown, policy: 'template' | 'occurrence') {
		this.owner = owner
		this.context = context
		this.policy = policy
	}

	/** Changing just the renderer can change captured outer values. */
	updateRenderFn(renderFn: ForBlockRenderFn<T, R>) {
		if (this.renderFn !== renderFn) {
			this.renderFn = renderFn
			this.owner.willUpdate()
		}
	}

	/** An updated selector invalidates even a stable iterable. */
	updateKey(key: ForBlockKey<T>) {
		if (this.key !== key) {
			this.key = key
			this.owner.willUpdate()
		}
	}

	/** Preserve HTML's eager snapshot and Paint's tracked, live data. */
	updateData(data: Iterable<T>) {
		this.data = this.policy === 'template' ? [...data] : data
		this.owner.willUpdate()
	}

	/** Capture all inputs before mutating any existing entries. */
	renderItems(isValid: () => boolean) {
		return runTracked(this.owner, () => {
			let items: T[]

			if (this.policy === 'template') {
				items = this.data as T[]
			}
			else {
				if (typeof this.data === 'object' && this.data !== null) {
					trackGet(this.data, '')
				}
				items = Array.from(this.data)
			}

			let keys = this.key == null ? items : items.map(item => this.getKey(item))
			let results = items.map((item, index) => this.renderFn.call(this.context, item, index))

			if (this.policy === 'occurrence' && this.key != null && new Set(keys).size !== keys.length) {
				throw new Error('Duplicate key in <lu:for>. Each explicit key must be unique.')
			}

			return {keys, results}
		}, isValid)
	}

	/** Property selectors are implicit reads that the transformer cannot see. */
	private getKey(item: T) {
		let key = this.key!
		if (typeof key === 'function') {
			return key(item)
		}

		if (typeof item === 'object' && item !== null || typeof item === 'function') {
			trackGet(item, key)
		}

		return item[key]
	}

	/** Skip the edit algorithm entirely on data-only updates. */
	getEdits(keys: readonly unknown[]) {
		if (this.oldKeys.length === keys.length && keys.every((key, i) => key === this.oldKeys[i])) {
			return null
		}

		return getEditRecord(this.oldKeys, keys, this.policy === 'template' && this.key == null, this.policy)
	}

	/** Commit independent key snapshots after hydration or a successful update. */
	commit(keys: readonly unknown[]) {
		this.oldKeys = keys
	}

	/** Clear retained input and key references on permanent removal. */
	dispose() {
		this.data = []
		this.oldKeys = []
		this.key = undefined
	}
}
