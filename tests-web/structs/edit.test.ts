import {describe, expect, test} from 'vitest'
import {EditType, getEditRecord} from '../../web/src'


describe('List edit records', () => {
	test('retains a longest stable sequence and moves a whole rotation in one operation', () => {
		let records = getEditRecord(['a', 'b', 'c', 'd'], ['b', 'c', 'd', 'a'])
		expect(records.map(record => record.type)).toEqual([
			EditType.Leave, EditType.Leave, EditType.Leave, EditType.Move,
		])
		expect(records.at(-1)).toMatchObject({fromIndex: 0, toIndex: 3, insertIndex: -1})
	})

	test('keeps the longest stable sequence for a keyed HTML permutation', () => {
		let previous = [...'ABCDEF']
		let next = [...'ACBDFE']
		let edits = getEditRecord(previous, next, false, 'template')
		let moves = edits.filter(edit => edit.type === EditType.Move)
		expect(moves.map(edit => previous[edit.fromIndex])).toEqual(['C', 'F'])
		expect(moves.map(edit => previous[edit.insertIndex])).toEqual(['B', 'E'])
	})

	test('keeps recycled HTML rows in place when their neighbours stay ordered', () => {
		let records = getEditRecord([...'ABC'], [...'AXC'], true, 'template')
		expect(records.map(record => record.type)).toEqual([
			EditType.Leave, EditType.LeaveModify, EditType.Leave,
		])
		expect(records[1].fromIndex).toBe(1)
	})

	test('minimizes moves across mixed keyed HTML insertions and deletions', () => {
		let records = getEditRecord([...'ABCDEF'], [...'ACBDFX'], false, 'template')
		expect(records.filter(record => record.type === EditType.Move)).toEqual([
			{type: EditType.Move, fromIndex: 2, toIndex: 1, insertIndex: 1},
		])
		expect(records[5].type).toBe(EditType.Insert)
		expect(records[6]).toMatchObject({type: EditType.Delete, fromIndex: 4})
	})

	test('keeps HTML insertion boundaries for empty and nonempty lists', () => {
		let empty = getEditRecord([], ['a', 'b'], true, 'template')
		expect(empty.map(edit => edit.insertIndex)).toEqual([0, 0])
		let before = getEditRecord(['a', 'b'], ['c', 'a', 'b'], false, 'template')
		expect(before[0]).toEqual({type: EditType.Insert, fromIndex: -1, toIndex: 0, insertIndex: 0})
	})

	test('matches repeated identities in occurrence order and never recycles keyed removals', () => {
		let records = getEditRecord(['a', 'b', 'a'], ['a', 'a', 'c'])
		expect(records.map(record => record.fromIndex)).toEqual([0, 2, -1, 1])
		expect(records[2].type).toBe(EditType.Insert)
		expect(records[3].type).toBe(EditType.Delete)

		let reused = getEditRecord(['a', 'b'], ['c', 'b'], true)
		expect(reused[0]).toMatchObject({type: EditType.LeaveModify, fromIndex: 0, toIndex: 0})
	})

	test('applies all insertions, moves and deletions relative to original stable boundaries', () => {
		let cases = [[], [1], [2, 1], [1, 2, 3], [3, 1, 4, 2], [2, 5, 4, 6], [4, 3, 2, 1]]
		for (let before of cases) {
			for (let after of cases) {
				let result = before.slice()
				for (let edit of getEditRecord(before, after)) {
					if (edit.type === EditType.Leave) {
						continue
					}
					if (edit.fromIndex !== -1) {
						result.splice(result.indexOf(before[edit.fromIndex]), 1)
					}
					if (edit.toIndex !== -1) {
						let position = edit.insertIndex === -1 ? result.length : result.indexOf(before[edit.insertIndex])
						result.splice(position, 0, after[edit.toIndex])
					}
				}
				expect(result).toEqual(after)
			}
		}
	})
})
