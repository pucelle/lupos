import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import transform from 'lupos/transformer'
import {emit, median, prepare, RECEIVER_CASES} from './transformer-workloads.mjs'


const require = createRequire(import.meta.url)
const baseline = process.argv[2] ? require(resolve(process.argv[2])).default : transform
const rounds = Number(process.env.LUPOS_ROUNDS ?? 12)
const cases = process.argv.length > 3 ? process.argv.slice(3) : [...RECEIVER_CASES, 'lupos.paint']


assert.ok(Number.isInteger(rounds) && rounds >= 2)
for (let id of cases) {
	// Use separate Programs so the first transform cannot warm the other's checker.
	let original = prepare(id)
	let first = measure(original.program, baseline)
	let {program, stats} = prepare(id)
	let cold = [first, measure(program, transform)]
	let count = stats.files > 1 ? Math.max(2, Math.ceil(rounds / 4)) : rounds
	let expected = digest(original.program, baseline)
	assert.equal(digest(program, transform), expected, id + ' changed output')

	let warm = paired(original.program, program, baseline, transform, count)
	let control = id === 'receivers-mixed-192' ? paired(program, program, transform, transform, count) : undefined
	let diagnostics = stats.rawSemanticDiagnostics
	console.log(JSON.stringify({id, count, cold, warm, control, expected, diagnostics}))
}


/** Exclude hashing, checker setup and downstream TypeScript emission from the measurements. */
function measure(program, fn) {
	return emit(program, fn).directMs
}


/** Compare every emitted JavaScript file, including the order and names of outputs. */
function digest(program, fn) {
	let hash = createHash('sha256')
	emit(program, fn, undefined, (name, code) => hash.update(name).update('\0').update(code))
	return hash.digest('hex')
}


/** Balance ordering and report paired differences as well as independent medians. */
function paired(original, program, first, second, count) {
	let a = []
	let b = []
	for (let i = 0; i < count; i++) {
		if (i % 4 === 0 || i % 4 === 3) {
			a.push(measure(original, first))
			b.push(measure(program, second))
		}
		else {
			b.push(measure(program, second))
			a.push(measure(original, first))
		}
	}

	let delta = b.map((time, i) => time - a[i]).sort((x, y) => x - y)
	return {
		before: median(a),
		after: median(b),
		delta: median(delta),
		q1: delta[Math.floor(count / 4)],
		q3: delta[Math.floor(count * 3 / 4)],
	}
}
