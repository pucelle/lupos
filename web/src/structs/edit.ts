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


/** Match equal identities in occurrence order, optionally recycling unused instances. */
export function getEditRecord<T>(previous: readonly T[], next: readonly T[], willReuse = false): EditRecord[] {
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

	let reused = new Set<number>()
	if (willReuse) {
		let index = 0
		for (let i = 0; i < matches.length && index < previous.length; i++) {
			if (matches[i] !== -1) {
				continue
			}

			while (used.has(index)) {
				index++
			}

			if (index < previous.length) {
				matches[i] = index
				reused.add(index)
				used.add(index++)
			}
		}
	}

	let stable = stableIndices(matches)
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
	for (let i = 0; i < previous.length; i++) {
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
