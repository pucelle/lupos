import {Session} from 'node:inspector/promises'
import {createRequire} from 'node:module'
import {constants, PerformanceObserver} from 'node:perf_hooks'
import {getHeapSpaceStatistics} from 'node:v8'


const require = createRequire(import.meta.url)
const MIB = 1024 * 1024


/** Observe native emit scheduling and mirror cache misses only in the profile process. */
export function countAffectedFiles() {
	let api = require('../cli/compiler/out/watch-builder')
	let {BuilderFileEmit} = require('typescript')
	let {MirrorSemanticService} = require('lupos/mirror-provider')
	let advance = api.advanceAffectedFiles
	let prepare = api.prepareDeclarationEmit
	let check = MirrorSemanticService.prototype.getSemanticDiagnostics
	let markClean = MirrorSemanticService.prototype.markClean
	let privateTemplateImports = []
	let js = 0
	let declarationsOnly = 0
	let reusedDeclarations = 0
	let mirrorChecks = 0

	api.advanceAffectedFiles = (builder, ...args) => {
		let change = advance(builder, ...args)
		if (builder.emitNextAffectedFile) {
			for (let kind of builder.state.affectedFilesPendingEmit?.values() ?? []) {
				if (kind & BuilderFileEmit.AllJs) {
					js++
				}
				else if (kind & BuilderFileEmit.DtsEmit) {
					declarationsOnly++
				}
			}
		}
		return change
	}

	api.prepareDeclarationEmit = (ts, builder, ...args) => {
		let queue = builder.state.affectedFilesPendingEmit
		let before = queue?.size ?? 0
		let result = prepare(ts, builder, ...args)
		reusedDeclarations += before - (queue?.size ?? 0)
		return result
	}

	MirrorSemanticService.prototype.getSemanticDiagnostics = function(context, token) {
		let state = this.mirrorBuilder.state
		let path = context.sourceFile.resolvedPath
		let cached = state.semanticDiagnosticsPerFile.has(path)
		let result = check.call(this, context, token)
		if (!cached || !state.semanticDiagnosticsFromOldState?.has(path)) {
			mirrorChecks++
		}
		return result
	}

	MirrorSemanticService.prototype.markClean = function(source) {
		markClean.call(this, source)
		let dependency = this.privateTemplateImports.get(source.fileName)
		if (dependency) {
			privateTemplateImports.push({importer: source.fileName, dependency})
		}
	}

	return () => {
		let counts = {js, declarationsOnly, reusedDeclarations, mirrorChecks, privateTemplateImports}
		privateTemplateImports = []
		js = declarationsOnly = reusedDeclarations = mirrorChecks = 0
		return counts
	}
}


/** Track collections during normal timing without forcing a collection or enabling the inspector. */
export function observeCollections() {
	let counts = {major: 0, minor: 0}
	let observer = new PerformanceObserver(list => record(list.getEntries()))
	observer.observe({entryTypes: ['gc']})

	/** Count only completed major and minor collections. */
	function record(entries) {
		for (let entry of entries) {
			if (entry.detail.kind === constants.NODE_PERFORMANCE_GC_MAJOR) {
				counts.major++
			}
			else if (entry.detail.kind === constants.NODE_PERFORMANCE_GC_MINOR) {
				counts.minor++
			}
		}
	}

	return () => {
		record(observer.takeRecords())
		observer.disconnect()
		return counts
	}
}


/** Sample only V8's old_space. Large objects and pooled pages are separate. */
export function oldSpaceMiB() {
	return getHeapSpaceStatistics().find(space => space.space_name === 'old_space').space_used_size / MIB
}


/** Install counters around the real cache in the isolated profile worker only. */
export function countRealpaths() {
	let api = require('../cli/compiler/out/compiler/watch-realpath')
	let original = api.withWatchRealpaths
	let requests = 0
	let misses = 0

	api.withWatchRealpaths = (host, start) => {
		let resolve = host.realpath.bind(host)
		host.realpath = path => {
			misses++
			return resolve(path)
		}

		original(host, () => {
			let cached = host.realpath
			host.realpath = path => {
				requests++
				return cached(path)
			}
			start()
		})
	}

	return () => {
		let counts = {requests, hits: requests - misses}
		requests = misses = 0
		return counts
	}
}


/** Estimate total allocation including short-lived objects, independently of retained heap. */
export async function sampleAllocations(run) {
	let session = new Session()
	session.connect()
	try {
		await session.post('HeapProfiler.startSampling', {
			samplingInterval: 32768,
			includeObjectsCollectedByMajorGC: true,
			includeObjectsCollectedByMinorGC: true,
		})

		let row = await run()
		let {profile} = await session.post('HeapProfiler.stopSampling')
		let bytes = profile.samples.reduce((sum, sample) => sum + sample.size, 0)
		return {...row, allocatedMiB: bytes / MIB}
	}
	finally {
		session.disconnect()
	}
}
