import type {CompiledTemplateResult} from './template-result-compiled'


/** Host operations for a positional list. Paint commits all roots together, HTML inserts each replacement. */
export interface TemplateListOperations<T, R> {

	/** Create and update one replacement before the next old sibling. */
	replace(result: R, old: T | undefined, before: T | undefined): T

	/** Release an entry that no longer belongs to the list. */
	remove(template: T): void

	/** Apply root changes after all inputs have succeeded. */
	commit?(next: T[], changed: boolean): void
}


/** Reuse a compatible prefix without allocating an array on an ordinary input update. */
export function updateTemplateResultList<
	R extends CompiledTemplateResult<unknown>,
	T extends {canUpdateBy(result: R): boolean, update(values: R['values']): void}
>(previous: T[], results: readonly R[], ops: TemplateListOperations<T, R>): T[] {
	let next = previous

	try {
		for (let i = 0; i < results.length; i++) {
			let old = previous[i]
			let result = results[i]

			if (old?.canUpdateBy(result)) {
				old.update(result.values)
			}
			else {
				if (next === previous) {
					next = previous.slice(0, results.length)
				}
				next[i] = ops.replace(result, old, previous[i + 1])
			}
		}

		if (next.length !== results.length) {
			next = next.slice(0, results.length)
		}

		ops.commit?.(next, next !== previous)
	}
	catch (error) {
		if (next !== previous) {
			releaseReplaced(next, previous, ops)
		}
		throw error
	}

	if (next !== previous) {
		releaseReplaced(previous, next, ops)
	}
	return next
}


/** Keep reused instances on both successful commits and failed replacements. */
function releaseReplaced<T, R>(items: T[], retained: T[], ops: TemplateListOperations<T, R>) {
	for (let i = 0; i < items.length; i++) {
		if (items[i] !== retained[i]) {
			ops.remove(items[i])
		}
	}
}
