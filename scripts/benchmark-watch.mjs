import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs'
import {join, resolve} from 'node:path'
import {fileURLToPath} from 'node:url'
import {parseArgs} from 'node:util'
import ts from 'typescript'
import {DIRECTORY, median} from './transformer-workloads.mjs'
import {createWatchWorkload, outputHash} from './watch-workload.mjs'
import {countAffectedFiles, countRealpaths, observeCollections, oldSpaceMiB, sampleAllocations} from './watch-metrics.mjs'


const FIELD = 'itemId: number = 0'
const DECLARATION_EDITS = 6
const DELETE_CYCLES = 8
const WARMUP_EDITS = 10
const HEAP_BUDGET_MIB = 16
const REPORT = join(DIRECTORY, 'watch-wow.json')


let {values} = parseArgs({
	options: {
		project: {type: 'string', default: '../../misttrek/wow'},
		edits: {type: 'string', default: '80'},
		worker: {type: 'string'},
		'watch-memory': {type: 'boolean', default: false},
		profile: {type: 'boolean', default: false},
		compare: {type: 'string'},
	},
})
let edits = Number(values.edits)
assert.ok(Number.isSafeInteger(edits) && edits >= 4, 'Specify at least four edits')

if (values.worker) {
	let result = await benchmark(values.project, edits, values.worker)
	console.log(JSON.stringify(result))
}
else {
	run(values.project, edits)
}


/** Keep forced GC and weak-reference checks out of the normal timing run. */
function run(project, count) {
	let watchMemory = values['watch-memory']
	let report = {node: process.version, typescript: ts.version, project, edits: count, watchMemory}
	mkdirSync(DIRECTORY, {recursive: true})

	let modes = ['timing', 'retention']
	if (values.profile) {
		modes.push('profile')
	}

	// Read before the first worker overwrites the default report.
	let baseline = values.compare && JSON.parse(readFileSync(resolve(values.compare), 'utf8'))
	for (let mode of modes) {
		let child = spawnSync(process.execPath, [
			'--expose-gc', fileURLToPath(import.meta.url), '--worker', mode,
			'--project', project, '--edits', String(mode === 'profile' ? 4 : count),
			...(watchMemory ? ['--watch-memory'] : []),
		], {encoding: 'utf8', stdio: ['ignore', 'pipe', 'inherit']})

		if (child.error) {
			throw child.error
		}
		assert.equal(child.status, 0, mode + ' failed')
		report[mode] = JSON.parse(child.stdout)
		console.log(mode, report[mode].summary)
		writeFileSync(REPORT, JSON.stringify(report, null, 2) + '\n')
	}

	assert.deepEqual(report.timing.hashes, report.retention.hashes, 'Output changed between watch runs')
	for (let other of [report.profile, baseline?.timing]) {
		if (other) {
			assert.deepEqual(checkpoints(report.timing), checkpoints(other), 'Watch output changed across configurations')
		}
	}

	console.log('Watch regression checks passed. Report saved to ' + REPORT)
}


/** Compare the initial build, four edits, added module, changed module and public field. */
function checkpoints(result) {
	return result.hashes.concat(result.samples.filter(row => row.hash).map(row => row.hash))
}


/** Exercise the same typed field and public shape edits used in the WoW optimization runs. */
async function benchmark(project, count, mode) {
	let collect = mode === 'retention'
	let realpaths = mode === 'profile' ? countRealpaths() : undefined
	let affected = mode === 'profile' ? countAffectedFiles() : undefined
	let collections = mode === 'timing' ? observeCollections() : undefined
	let {root, measure, outputs} = createWatchWorkload(project, collect, values['watch-memory'])
	let file = root + '/src/components/fishing.ts'
	let output = root + '/out/components/fishing.js'
	let original = readFileSync(file, 'utf8')
	assert.ok(original.includes(FIELD), 'Expected the WoW fishing component initializer')

	let samples = []
	let hashes = []
	let timings = []

	/** Keep compact progress on stderr so stdout is a single machine-readable result. */
	async function save(stage, name, text, error) {
		let run = () => measure(stage, name, text, error)
		let row = realpaths && (stage === 'edit4' || stage === 'publicField')
			? await sampleAllocations(run)
			: await run()
		if (realpaths && affected) {
			row.realpaths = realpaths()
			row.affected = affected()
		}
		if (collections) {
			row.oldSpaceMiB = oldSpaceMiB()
		}

		samples.push(row)
		if (!stage.startsWith('edit') || Number(stage.slice(4)) % 10 === 0) {
			let heap = row.retainedMiB ?? row.heapMiB
			console.error(stage, Math.round(row.ms) + ' ms', heap.toFixed(1) + ' MiB heap')
		}

		return row
	}

	let initial = await save('initial', file, original)
	hashes.push(outputHash(outputs))
	assert.ok(outputs.get(output)?.includes('itemId = 0;'), 'Missing initial fishing output')
	if (collect) {
		assert.equal(initial.mirrors, 1)
		await deferMirrors(root, save)
	}

	for (let i = 1; i <= count; i++) {
		let row = await save('edit' + i, file, changeField(original, i))
		timings.push(row.ms)
		assert.ok(outputs.get(output).includes('itemId = ' + i + ';'), 'Stale output on edit ' + i)
		if (collect) {
			assert.equal(row.mirrors, 1, 'Missing active mirror on edit ' + i)
		}
		if (i <= 4) {
			hashes.push(outputHash(outputs))
		}
	}

	let summary = {
		initialMs: initial.ms,
		firstEditMs: timings[0],
		earlyMedianMs: median(timings.slice(1, 4)),
		warmMedianMs: median(timings.slice(1)),
		warmP95Ms: timings.slice(1).sort((a, b) => a - b)[Math.ceil((count - 1) * 0.95) - 1],
		lastEditMs: timings.at(-1),
	}
	if (collect) {
		checkGrowth(samples, count, summary)
		await churnSources(root, save, outputs)
		await addPublicField(file, original, save)
	}
	else {
		await timeChanges(root, file, original, count, save, outputs)
	}

	await save('restore', file, original)
	assert.ok(outputs.get(output).includes('itemId = 0;'))
	if (collect) {
		assert.equal(outputHash(outputs), hashes[0], 'Restoring inputs did not restore the initial output')
	}

	summary.peakMiB = samples.at(-1).peakMiB
	if (collections) {
		summary.collections = collections()
		summary.oldSpaceGrowthMiB = samples[count].oldSpaceMiB - initial.oldSpaceMiB
	}

	if (realpaths) {
		for (let row of samples.filter(sample => sample.allocatedMiB !== undefined)) {
			summary[row.stage] = {allocatedMiB: row.allocatedMiB, ...row.realpaths, ...row.affected}
		}
	}

	return {summary, hashes, samples}
}


/** Change only the first field, leaving the second fishing class intact. */
function changeField(original, value) {
	return original.replace(FIELD, 'itemId: number = ' + value)
}


/** Exercise the deferred builder without any JavaScript emit to clear old state. */
async function deferMirrors(root, save) {
	for (let i = 1; i <= DECLARATION_EDITS; i++) {
		let row = await save('ambient' + i, root + '/src/tmp-watch-ambient.d.ts', 'export type Trial = ' + i)
		if (i === DECLARATION_EDITS) {
			assert.equal(row.mirrors, 0, 'Deferred mirror program was never released')
		}
	}
}


/** Compare steady-state windows rather than charging startup and JIT warmup against the budget. */
function checkGrowth(samples, count, summary) {
	let edits = samples.slice(-count)
	if (count >= WARMUP_EDITS * 3) {
		let heap = edits.map(row => row.retainedMiB)
		let early = median(heap.slice(WARMUP_EDITS, WARMUP_EDITS * 2))
		let late = median(heap.slice(-WARMUP_EDITS))
		summary.growthMiB = late - early
		assert.ok(summary.growthMiB <= HEAP_BUDGET_MIB,
			'Retained heap grew by ' + summary.growthMiB.toFixed(1) + ' MiB')
	}
}


/** A deleted source with a diagnostic must be collectible before the next successful emit. */
async function churnSources(root, save, outputs) {
	for (let i = 1; i <= DELETE_CYCLES; i++) {
		let name = 'tmp-watch-churn-' + i
		let file = root + '/src/' + name + '.ts'
		let text = [
			"import {html} from 'lupos.html'",
			'export const trial=html`<lu:if></lu:if>`',
			'//' + String(i).repeat(65536),
		].join('\n')
		await save('add' + i, file, text, 6210)
		await save('remove' + i, file, undefined)
		outputs.delete(root + '/out/' + name + '.js')
		outputs.delete(root + '/out/' + name + '.d.ts')
	}
}


/** Return to edit four so the hashes match the original short benchmark. */
async function timeChanges(root, file, original, count, save, outputs) {
	let fourth = changeField(original, 4)
	if (count !== 4) {
		await save('reset', file, fourth)
	}

	let module = root + '/src/tmp-watch-trial.ts'
	for (let i of [1, 2]) {
		let row = await save(i === 1 ? 'newModule' : 'changeModule', module, 'export const value = ' + i)
		assert.ok(outputs.get(root + '/out/tmp-watch-trial.js')?.includes('value = ' + i))
		row.hash = outputHash(outputs)
	}

	let row = await addPublicField(file, original, save)
	assert.ok(outputs.get(root + '/out/components/fishing.d.ts')?.includes('testCounter: number'))
	row.hash = outputHash(outputs)
}


/** Include the same public declaration change in the separate retained-heap run. */
function addPublicField(file, original, save) {
	let shape = original.replace(FIELD, 'itemId: number = 4\n\tpublic testCounter = 0')
	return save('publicField', file, shape)
}
