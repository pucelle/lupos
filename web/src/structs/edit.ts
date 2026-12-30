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


/** Represents matched positions and the previous indices already in use. */
interface ListMatches {

	/** The previous index for each new item. */
	matches: number[]

	/** The previous indices assigned to new items. */
	used: Set<number>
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


/** Returns row edits that respect the host's identity rules and minimize moves of retained rows. */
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

	let {matches, used} = policy === 'template'
		? matchTemplates(previous, next, willReuse)
		: matchOccurrences(previous, next)

	return createRecords(matches, used, previous.length, willReuse, policy === 'template')
}


/** Match repeated identities in occurrence order, preserving each instance independently. */
function matchOccurrences<T>(previous: readonly T[], next: readonly T[]): ListMatches {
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

	return {matches, used}
}


/** HTML recycles rows positionally with little overlap and matches the last copy of each new identity. */
function matchTemplates<T>(previous: readonly T[], next: readonly T[], willReuse: boolean): ListMatches {
	let positions = new Map<T, number>()
	for (let i = 0; i < next.length; i++) {
		positions.set(next[i], i)
	}

	let matches = new Array<number>(next.length).fill(-1)
	let used = new Set<number>()
	let overlap = 0

	for (let i = 0; i < previous.length; i++) {
		let at = positions.get(previous[i])
		if (at !== undefined) {
			overlap++
			if (matches[at] < 0) {
				matches[at] = i
				used.add(i)
			}
		}
	}

	if (willReuse && overlap / (previous.length + 1) < 0.2) {
		matches.fill(-1)
		used.clear()
	}

	return {matches, used}
}


/** Recycle unused rows, then express changes relative to original insertion boundaries. */
function createRecords(
	matches: number[],
	used: Set<number>,
	length: number,
	willReuse: boolean,
	preferMatched: boolean
): EditRecord[] {
	let reused: Set<number> | undefined
	if (willReuse) {
		reused = new Set<number>()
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

	// Follow the stable sequence backward as the edit records are filled.
	let {lastStable, links} = stableIndices(matches, preferMatched ? reused : undefined)
	let records = new Array<EditRecord>(matches.length)
	let boundary = -1

	for (let i = matches.length - 1; i >= 0; i--) {
		let fromIndex = matches[i]
		let isStable = i === lastStable
		let type: EditType

		if (fromIndex < 0) {
			type = EditType.Insert
		}
		else if (isStable) {
			type = reused?.has(fromIndex) ? EditType.LeaveModify : EditType.Leave
		}
		else {
			type = reused?.has(fromIndex) ? EditType.MoveModify : EditType.Move
		}

		records[i] = {type, fromIndex, toIndex: i, insertIndex: isStable ? -1 : boundary}
		if (isStable) {
			boundary = fromIndex
			lastStable = links[i]
		}
	}

	if (used.size === length) {
		return records
	}

	for (let i = 0; i < length; i++) {
		if (!used.has(i)) {
			records.push({type: EditType.Delete, fromIndex: i, toIndex: -1, insertIndex: -1})
		}
	}

	return records
}


/** Find the longest increasing subsequence of matched source indices to minimize moves. */
function stableIndices(matches: number[], reused?: Set<number>): {lastStable: number; links: number[]} {
	let lastStable = -1
	let tails: number[] = []
	let links = new Array<number>(matches.length)

	for (let i = 0; i < matches.length; i++) {
		let value = matches[i]
		if (value < 0) {
			continue
		}

		let low = 0
		let high = tails.length

		// An increasing index extends the longest sequence without a search.
		if (high > 0 && matches[tails[high - 1]] < value) {
			low = high
		}

		while (low < high) {
			let mid = low + ((high - low) >>> 1)
			if (matches[tails[mid]] < value) {
				low = mid + 1
			}
			else {
				high = mid
			}
		}

		// For equal lengths, prefer keeping a matched HTML row in place over a recycled row.
		if (low === tails.length || low === tails.length - 1 && !reused?.has(value)) {
			lastStable = i
		}

		links[i] = low > 0 ? tails[low - 1] : -1
		tails[low] = i
	}

	return {lastStable, links}
}
