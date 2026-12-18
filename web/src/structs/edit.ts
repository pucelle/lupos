/** Retained list operations shared by template runtimes. */
export enum EditType {

	/** Matched items keep their positions relative to other stable items. */
	Leave,

	/** An unmatched item may reuse a compatible instance in place. */
	LeaveModify,

	/** A matched instance moves to the next stable boundary. */
	Move,

	/** Reuse an unmatched instance at a different position. */
	MoveModify,

	/** No existing instance is available. */
	Insert,

	/** An old instance has no remaining use. */
	Delete,
}


/** One operation against the original list, in destination order followed by deletions. */
export interface EditRecord {

	/** How to apply this match. */
	type: EditType

	/** Source index, or -1 for a new item. */
	fromIndex: number

	/** Destination index, or -1 for deletion. */
	toIndex: number

	/** Original index of the next stable item, or -1 for the end. */
	insertIndex: number
}


/**
 * Paint matches repeated identities by occurrence and minimizes moves.
 * HTML preserves its established insertion boundaries and optional row recycling.
 */
export function getEditRecord<T>(
	previous: readonly T[],
	next: readonly T[],
	willReuse = false,
	policy: 'occurrence' | 'template' = 'occurrence'
): EditRecord[] {

	// HTML's empty insertion boundary is the beginning of its original range.
	if (policy === 'template' && previous.length === 0) {
		return next.map((_, toIndex) => ({type: EditType.Insert, fromIndex: -1, toIndex, insertIndex: 0}))
	}

	let {matches, used, stable} = policy === 'template'
		? matchTemplates(previous, next, willReuse)
		: matchOccurrences(previous, next)

	return createRecords(matches, used, previous.length, willReuse, stable)
}


/** Match repeated identities in occurrence order, preserving each instance independently. */
function matchOccurrences<T>(previous: readonly T[], next: readonly T[]) {
	let available = new Map<T, number[]>()
	for (let i = previous.length - 1; i >= 0; i--) {
		let indices = available.get(previous[i])
		if (indices) {
			indices.push(i)
		}
		else {
			available.set(previous[i], [i])
		}
	}

	let used = new Set<number>()
	let matches = next.map(item => {
		let index = available.get(item)?.pop() ?? -1
		if (index >= 0) {
			used.add(index)
		}

		return index
	})

	return {matches, used, stable: undefined}
}


/** HTML recycles rows positionally with little overlap and matches the last copy of each new identity. */
function matchTemplates<T>(previous: readonly T[], next: readonly T[], willReuse: boolean) {
	let positions = new Map<T, number>()
	for (let i = 0; i < next.length; i++) {
		positions.set(next[i], i)
	}

	let matches = new Array<number>(next.length).fill(-1)
	let used = new Set<number>()
	let destinations: number[] = []
	let overlap = 0

	for (let i = 0; i < previous.length; i++) {
		let at = positions.get(previous[i])
		if (at !== undefined) {
			overlap++
			if (matches[at] < 0) {
				matches[at] = i
				used.add(i)
				destinations.push(at)
			}
		}
	}

	if (willReuse && overlap / (previous.length + 1) < 0.2) {
		matches.fill(-1)
		used.clear()
		return {matches, used, stable: undefined}
	}

	return {matches, used, stable: stableTemplateIndices(destinations)}
}


/** Keep HTML's original choice of stable runs so moves and part callbacks keep their order. */
function stableTemplateIndices(destinations: number[]) {
	let stable = new Set<number>()
	let last = -1

	for (let start = 0; start < destinations.length;) {
		let end = start + 1
		while (end < destinations.length && destinations[end] > destinations[end - 1]) {
			end++
		}

		if (destinations[start] > last || end - start > stable.size) {
			if (destinations[start] <= last) {
				stable.clear()
			}
			for (let i = start; i < end; i++) {
				stable.add(destinations[i])
			}
			last = destinations[end - 1]
		}
		start = end
	}

	return stable
}


/** Recycle unused rows, then express changes relative to original insertion boundaries. */
function createRecords(
	matches: number[],
	used: Set<number>,
	length: number,
	willReuse: boolean,
	stable?: Set<number>
) {
	let reused = new Set<number>()
	if (willReuse) {
		let index = 0
		for (let i = 0; i < matches.length && index < length; i++) {
			if (matches[i] !== -1) {
				continue
			}

			while (used.has(index)) {
				index++
			}

			if (index < length) {
				matches[i] = index
				reused.add(index)
				used.add(index++)
			}
		}
	}

	stable ??= stableIndices(matches)
	let records: EditRecord[] = []
	let boundary = -1

	for (let i = matches.length - 1; i >= 0; i--) {
		let fromIndex = matches[i]
		let type: EditType

		if (fromIndex < 0) {
			type = EditType.Insert
		}
		else if (stable.has(i)) {
			type = reused.has(fromIndex) ? EditType.LeaveModify : EditType.Leave
		}
		else {
			type = reused.has(fromIndex) ? EditType.MoveModify : EditType.Move
		}

		records.push({type, fromIndex, toIndex: i, insertIndex: stable.has(i) ? -1 : boundary})
		if (stable.has(i)) {
			boundary = fromIndex
		}
	}

	records.reverse()

	for (let i = 0; i < length; i++) {
		if (!used.has(i)) {
			records.push({type: EditType.Delete, fromIndex: i, toIndex: -1, insertIndex: -1})
		}
	}

	return records
}


/** Find the longest increasing subsequence of matched source indices to minimize moves. */
function stableIndices(matches: number[]) {
	let tails: number[] = []
	let links: number[] = []

	for (let i = 0; i < matches.length; i++) {
		let value = matches[i]
		if (value < 0) {
			continue
		}

		let low = 0
		let high = tails.length
		while (low < high) {
			let mid = Math.floor((low + high) / 2)
			if (matches[tails[mid]] < value) {
				low = mid + 1
			}
			else {
				high = mid
			}
		}

		links[i] = tails[low - 1] ?? -1
		tails[low] = i
	}

	let stable = new Set<number>()
	for (let i = tails.at(-1) ?? -1; i >= 0; i = links[i]) {
		stable.add(i)
	}

	return stable
}
