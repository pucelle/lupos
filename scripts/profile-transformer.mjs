import assert from 'node:assert/strict'
import {spawnSync} from 'node:child_process'
import {readFileSync, writeFileSync} from 'node:fs'
import {Session} from 'node:inspector/promises'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {DIRECTORY, emit, prepare, runCases} from './transformer-workloads.mjs'
import {stages} from './transformer-instrumentation.mjs'


/** Inclusive groups may overlap. Keep each stack's contribution to a group unique. */
const GROUPS = {
	mirror: /mirror-provider\/|ts-mirror\//,
	areaClassification: /area-tree\.js:\d+ checkType$/,
	visitNode: /tracking\/area\.js:\d+ visitNode$/,
	observedMethods: / methodTracking$/,
	typeFormatting: / typeToString$/,
	voidChecks: / isVoidReturning$/,
	manualTracking: / checkStopAnyTracking$/,
	prepass: / runSourceFilePrepass$/,
	receiverCapture: /tracking\/capturer\.js:\d+ (captureReceiver|captureKey)$/,
	trackingMetadata: / (trackingMetadata|resolveMarker|methodTable|inheritedMarker)$/,
	interpolation: /interpolator\.js:\d+ outputSelf$/,
	optimizer: /optimizer\.js:\d+ optimize$/,
	hashing: /core\/hashing\.js:/,
	session: /transform-session\.js:\d+ getState$/,
	template: /template\/(paint|parsers|html-svg)/,
}
const MODES = ['--cpu', '--heap', '--stages']
const FLAGS = [...MODES, '--retention'].filter(mode => process.argv.includes(mode))


/** Run each stage probe in a separate process so the sampling profiles never include wrappers. */
async function main() {
	let id = process.argv[3]
	if (!['--worker', '--instrument'].includes(process.argv[2])) {
		for (let arg of process.argv.slice(2)) {
			assert.ok(FLAGS.includes(arg) || arg.startsWith('--case=') || arg === '--summarize', 'Unknown option ' + arg)
		}
	}
	if (process.argv[2] === '--summarize') {
		summarizeFiles()
	}
	else if (process.argv[2] === '--instrument') {
		console.log(JSON.stringify(stages(id)))
	}
	else if (process.argv[2] === '--worker') {
		let modes = FLAGS.length ? FLAGS : MODES
		let result = {}
		if (modes.includes('--cpu') || modes.includes('--heap')) {
			result = await profile(id, modes)
		}
		if (modes.includes('--retention')) {
			result.revisions = await revisions(id)
		}
		if (modes.includes('--stages')) {
			let worker = spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--instrument', id], {
				encoding: 'utf8',
				stdio: ['ignore', 'pipe', 'inherit'],
			})
			assert.equal(worker.status, 0, 'Stage instrumentation failed')
			result.stages = JSON.parse(worker.stdout)
		}
		result.summary = Object.keys(result).join(', ')
		console.log(JSON.stringify(result))
	}
	else {
		runCases(import.meta.url, 'profile', FLAGS)
	}
}


/** Collect CPU and allocation stacks separately, using the normal transformer throughout. */
async function profile(id, modes) {
	let {default: transform} = await import('lupos/transformer')
	let {program} = prepare(id)
	let name = (process.env.LUPOS_PROFILE_PREFIX ?? '') + id
	let session = new Session()
	session.connect()

	let run = () => emit(program, transform)
	let result = {}
	try {
		if (modes.includes('--cpu')) {
			await session.post('Profiler.enable')
			await session.post('Profiler.setSamplingInterval', {interval: 500})
			result.cold = await sampleCPU(session, name + '-cold', run, 1)
		}

		run()
		let single = run()
		let rounds = Math.min(35, Math.max(2, Math.ceil(750 / single.directMs)))
		if (modes.includes('--cpu')) {
			result.cpu = await sampleCPU(session, name, run, rounds)
			await session.post('Profiler.disable')
		}

		if (modes.includes('--heap')) {
			await session.post('HeapProfiler.enable')
			let count = Math.min(4, rounds)
			result.heap = await sampleHeap(session, name, run, count, true)
			result.live = await sampleHeap(session, name + '-live', run, count, false)
			await session.post('HeapProfiler.disable')
			result.postGC = retained(run, count)
		}
	}
	finally {
		session.disconnect()
	}
	return result
}


/** CPU shares use sample counts. GC and TypeScript downstream emission remain visible separately. */
async function sampleCPU(session, name, run, rounds) {
	await session.post('Profiler.start')
	for (let i = 0; i < rounds; i++) {
		run()
	}
	let {profile} = await session.post('Profiler.stop')
	writeFileSync(join(DIRECTORY, name + '.cpuprofile'), JSON.stringify(profile))
	return summarizeCPU(profile, rounds)
}


/** Resolve the CPU profiler's numeric child references. */
function summarizeCPU(profile, rounds) {
	let nodes = new Map(profile.nodes.map(node => [node.id, node]))
	return summarize(profile.nodes[0], id => nodes.get(id), node => node.hitCount ?? 0, rounds)
}


/** Compare sampled allocations including collected objects with samples still alive after GC. */
async function sampleHeap(session, name, run, rounds, collected) {
	global.gc()
	await session.post('HeapProfiler.startSampling', {
		samplingInterval: 32768,
		includeObjectsCollectedByMajorGC: collected,
		includeObjectsCollectedByMinorGC: collected,
	})
	for (let i = 0; i < rounds; i++) {
		run()
	}
	global.gc()
	let {profile} = await session.post('HeapProfiler.stopSampling')
	writeFileSync(join(DIRECTORY, name + '.heapprofile'), JSON.stringify(profile))
	return summarizeHeap(profile, rounds)
}


/** Heap samples already form a tree and selfSize is counted in bytes. */
function summarizeHeap(profile, rounds) {
	return summarize(profile.head, node => node, node => node.selfSize, rounds)
}


/** Track the whole isolate's live heap after repeated emits with the program still in use. */
function retained(run, count) {
	let live = []
	for (let i = 0; i <= count; i++) {
		if (i) {
			run()
		}
		global.gc()
		live.push(process.memoryUsage().heapUsed)
	}
	return live
}


/** Check which previous Programs survive when a later compilation replaces the active context. */
async function revisions(id) {
	let {default: transform} = await import('lupos/transformer')
	let references = []
	let samples = []

	/** Release strong locals before crossing the event loop and forcing collection. */
	function compileRevision() {
		let {program} = prepare(id)
		references.push(new WeakRef(program))
		emit(program, transform)
	}

	for (let i = 0; i < 6; i++) {
		compileRevision()
		await new Promise(resolve => setImmediate(resolve))
		global.gc()
		global.gc()
		samples.push({
			heap: process.memoryUsage().heapUsed,
			livePrograms: references.filter(ref => ref.deref()).length,
		})
	}

	return samples
}


/** Attribute library work to its nearest Lupos caller, keeping self and inclusive weights distinct. */
function summarize(root, getChild, weight, rounds) {
	let self = new Map()
	let inclusive = new Map()
	let owner = new Map()
	let ancestors = new Set()
	let groups = Object.fromEntries(Object.keys(GROUPS).map(key => [key, 0]))
	let stack = new Set()
	let total = 0
	let inside = 0
	let gc = 0

	/** Sum recursion only once for each distinct function in an inclusive stack. */
	function visit(node, active, caller) {
		let frame = node.callFrame
		let path = frame.url.replaceAll('\\', '/')
		let local = path.split('/cli/transformer/out/')[1]
		let name = (local || path.split('/').at(-1)) + ':' + (frame.lineNumber + 1)
			+ ' ' + (frame.functionName || '<anonymous>')
		let value = weight(node)
		total += value
		if (frame.functionName === '(garbage collector)') {
			gc += value
		}

		active ||= frame.functionName === 'runLupos' && path.endsWith('/transformer-workloads.mjs')
		if (local) {
			caller = name
		}

		let entered = []
		if (active) {
			for (let key in GROUPS) {
				if (!stack.has(key) && GROUPS[key].test(name)) {
					stack.add(key)
					entered.push(key)
				}
			}
		}

		let added = active && !ancestors.has(name)
		if (added) {
			ancestors.add(name)
		}
		if (active && value) {
			inside += value
			for (let group of stack) {
				groups[group] += value
			}
			add(self, name, value)
			add(owner, caller || 'boundary', value)
			for (let ancestor of ancestors) {
				add(inclusive, ancestor, value)
			}
		}
		for (let child of node.children ?? []) {
			visit(getChild(child), active, caller)
		}
		for (let key of entered) {
			stack.delete(key)
		}
		if (added) {
			ancestors.delete(name)
		}
	}

	visit(root, false, null)
	return {rounds, total, inside, gc, groups, self: top(self), inclusive: top(inclusive), owner: top(owner)}
}


/** Accumulate sample counts or allocation bytes. */
function add(map, name, value) {
	map.set(name, (map.get(name) ?? 0) + value)
}


/** Retain the largest entries in the report. Full call trees are in the inspector files. */
function top(map) {
	return Object.fromEntries([...map].sort((a, b) => b[1] - a[1]).slice(0, 40))
}


/** Reclassify the last complete run without collecting another set of samples. */
function summarizeFiles() {
	let report = JSON.parse(readFileSync(join(DIRECTORY, 'profile.json'), 'utf8'))
	for (let [id, result] of Object.entries(report.cases)) {
		for (let key of ['cpu', 'cold', 'heap', 'live']) {
			let suffix = key === 'cold' || key === 'live' ? '-' + key : ''
			let cpu = key === 'cpu' || key === 'cold'
			let file = id + suffix + (cpu ? '.cpuprofile' : '.heapprofile')
			let profile = JSON.parse(readFileSync(join(DIRECTORY, file), 'utf8'))
			let analyze = cpu ? summarizeCPU : summarizeHeap
			let summary = analyze(profile, result[key].rounds)
			assert.equal(summary.total, result[key].total, 'Run profile:transformer again to refresh ' + file)
			result[key] = summary
		}
	}
	writeFileSync(join(DIRECTORY, 'summary.json'), JSON.stringify(report, null, 2) + '\n')
}


await main()
