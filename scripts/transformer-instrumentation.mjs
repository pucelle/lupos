import assert from 'node:assert/strict'
import {createRequire} from 'node:module'
import {emit, prepare} from './transformer-workloads.mjs'


const require = createRequire(import.meta.url)
const OUT = '../cli/transformer/out/'
const TRACKING = OUT + 'lupos/tracking/'


/** Install probes in this disposable process before the compiled visitors register. */
export function stages(id) {
	let stats = {}
	let enabled = false
	let nested = 0

	/** Subtract nested timed calls, including repeated visits to the same stage. */
	function timed(name, fn) {
		assert.equal(typeof fn, 'function', name)
		let row = stats[name] ??= {calls: 0, selfMs: 0, inclusiveMs: 0}
		return function measured(...args) {
			if (!enabled) {
				return fn.apply(this, args)
			}

			let parent = nested
			nested = 0
			let start = performance.now()
			try {
				return fn.apply(this, args)
			}
			finally {
				let elapsed = performance.now() - start
				row.calls++
				row.selfMs += elapsed - nested
				row.inclusiveMs += elapsed
				nested = parent + elapsed
			}
		}
	}

	/** Count repeated identities as candidates for caching, including negative lookups. */
	function probe(object, key, name, identities = false) {
		let original = object[key]
		let wrap = timed(name, original)
		if (identities) {
			let seen = new WeakMap()
			stats[name].repeats = 0
			object[key] = function(first, ...rest) {
				if (enabled && first && typeof first === 'object') {
					let keys = seen.get(first)
					let key = typeof rest[0] === 'string' ? rest[0] : undefined
					if (!keys) {
						keys = new Set()
						seen.set(first, keys)
					}

					if (keys.has(key)) {
						stats[name].repeats++
					}
					else {
						keys.add(key)
					}
				}
				return wrap.call(this, first, ...rest)
			}
		}
		else {
			object[key] = wrap
		}
	}

	/** Count outcomes separately from timed probes, including negative lookups. */
	function outcomes(object, key, name = key) {
		probe(object, key, name, true)
		let row = stats[name]
		let measure = object[key]
		let depth = 0
		row.results = {}

		object[key] = function(...args) {
			if (!enabled) {
				return measure.apply(this, args)
			}

			depth++
			row.depth = Math.max(row.depth ?? 0, depth)
			try {
				let result = measure.apply(this, args)
				let value = result && typeof result === 'object' ? 'found' : String(result)
				row.results[value] = (row.results[value] ?? 0) + 1
				return result
			}
			finally {
				depth--
			}
		}
	}

	let prepass = require(OUT + 'core/source-file-prepass')
	let register = prepass.defineSourceFilePrepass
	prepass.defineSourceFilePrepass = hooks => {
		let stack = new Error().stack
		let name = !hooks.enter ? 'assignment candidate'
			: stack.includes('scope-tree.js') ? 'scopes'
			: stack.includes('area-state.js') ? 'manual call index' : 'other prepass'
		for (let key of Object.keys(hooks)) {
			if (typeof hooks[key] === 'function') {
				probe(hooks, key, name + ' ' + key)
			}
		}
		register(hooks)
	}
	probe(prepass, 'runSourceFilePrepass', 'prepass')

	let visitor = require(OUT + 'core/visitor')
	let define = visitor.defineVisitor
	visitor.defineVisitor = (...args) => {
		let path = new Error().stack.replaceAll('\\', '/')
		let name = path.includes('/tracking/visitor.js') ? 'tracking'
			: path.includes('/decorators/') ? 'decorators'
			: path.includes('/template/html-svg.js') ? 'HTML'
			: path.includes('/template/paint/') ? 'Paint' : 'other visitors'
		let enter = timed(name, args.pop())
		define(...args, node => {
			let leave = enter(node)
			return leave && timed(name, leave)
		})
	}

	let transform = require('lupos/transformer').default
	let core = require(OUT + 'core')
	let {program, stats: workload} = prepare(id)
	let checker = program.getTypeChecker()
	for (let key of [
		'getTypeAtLocation', 'getSymbolAtLocation', 'getResolvedSignature', 'getPropertiesOfType',
		'getSignatureFromDeclaration', 'typeToString',
	]) {
		probe(checker, key, key, true)
	}

	let session = core.TransformSession.prototype
	let callbacks = require(OUT + 'core/visitor-callbacks')
	probe(require(OUT + 'core/global'), 'createTransformSession', 'session setup')
	probe(callbacks, 'runPreVisitCallbacks', 'pre-visit')
	probe(callbacks, 'runPostVisitCallbacks', 'post-visit')
	probe(session, 'callJustVisitedCallbacks', 'deferred')
	probe(session, 'getState', 'session lookup')
	probe(core.Interpolator, 'outputSelf', 'interpolation')
	// Local calls to add() bypass the namespace export. Count the registered operations instead.
	for (let key of ['add', 'move', 'remove', 'replace', 'before', 'after', 'prepend', 'append']) {
		probe(core.Interpolator, key, 'edit requests')
	}
	let mirror = require(OUT + 'mirror-provider/semantic-service').MirrorSemanticService.prototype
	probe(mirror, 'resolveNode', 'mirror lookup', true)
	probe(mirror, 'findCopy', 'mirror span search')
	probe(core.Hashing, 'hashNode', 'raw hash', true)
	probe(core.Hashing, 'hashMayNewNode', 'contextual hash', true)

	let tracking = require(TRACKING + 'index')
	let capturer = require(TRACKING + 'capturer').TrackingCapturer.prototype
	probe(tracking.TrackingAreaTree, 'createArea', 'area creation')
	outcomes(tracking.ObservedChecker, 'getSelfObserved', 'observed')
	outcomes(tracking.ObservedChecker, 'getElementsObserved')
	outcomes(require(TRACKING + 'patch').TrackingPatch, 'getCustomTrackingItemsByNode')
	probe(core.DeclarationScope.prototype, 'setLocalVariable', 'register declaration')
	probe(core.DeclarationScope.prototype, 'visitNode', 'declaration candidate')
	probe(require(TRACKING + 'area-state').TrackingAreaState.prototype, 'checkStopAnyTracking', 'manual tracking')
	probe(require(TRACKING + 'captured-hashing').CapturedHashing, 'hash', 'capture hash', true)
	probe(capturer, 'capture', 'capture path')
	probe(capturer, 'captureReceiver', 'receiver capture')
	probe(capturer, 'captureKey', 'capture')
	probe(capturer, 'checkReferences', 'references')
	probe(require(TRACKING + 'optimizer').Optimizer, 'optimize', 'optimizer')
	probe(require(TRACKING + 'emitter').TrackingEmitter.prototype, 'emit', 'tracking emission')

	let inputs = require(OUT + 'template/component-input')
	for (let key of ['componentMember', 'componentDeclarations', 'hasComponentEvent']) {
		probe(inputs, key, key, true)
	}

	// Only measure work under the transformer, excluding TypeScript's own checker activity.
	function inside(fn) {
		return (...args) => {
			enabled = true
			try {
				return fn(...args)
			}
			finally {
				enabled = false
			}
		}
	}

	let instrumented = (context, extras) => {
		let apply = inside(timed('context', () => transform(context, extras)))()
		return inside(timed('traversal and unclassified', apply))
	}

	let warm = emit(program, transform)
	let helper = core.transformContext.helper
	probe(helper.types, 'splitUnionTypeToStringList', 'union members', true)
	probe(helper.access, 'methodTracking', 'observed methods')
	probe(helper, 'isVoidReturning', 'void checks', true)
	for (let key of ['isAccess', 'getElementsAccess', 'getAccessParts', 'getOwnPropertyReadAccess']) {
		outcomes(helper.access, key)
	}
	outcomes(helper.assign, 'isWithinAssignmentTo')
	outcomes(helper.assign, 'isAssignment')
	outcomes(helper.parameter, 'getCallParameters')
	outcomes(helper.types, 'isReadonly')
	outcomes(helper.symbol, 'isOfTypescriptLib')

	// Time iterator advancement separately from the work performed by its consumer.
	let walk = helper.parameter.walkDeconstructedArgumentTypeItems
	let next = timed('argument advancement', iterator => iterator.next())
	let argumentsRow = stats['argument advancement']
	argumentsRow.items = 0
	helper.parameter.walkDeconstructedArgumentTypeItems = function*(...args) {
		let iterator = walk.apply(this, args)
		for (let item = next(iterator); !item.done; item = next(iterator)) {
			argumentsRow.items++
			yield item.value
		}
	}

	// Count index reads and area activation separately from the timed prepass hooks.
	let index = {lookups: 0, distinct: 0, rootOnlyFiles: 0, activeAreas: 0}
	let files = []
	let getIndexState = core.VisitTree.getIndexState
	core.VisitTree.getIndexState = () => {
		let state = getIndexState()
		let seen = new Set()
		files.push({seen, root: core.transformSession.sourceFile})

		for (let method of ['get', 'has']) {
			let original = state.indices[method]
			state.indices[method] = function(node) {
				index.lookups++
				seen.add(node)
				return original.call(this, node)
			}
		}

		return state
	}

	let exit = capturer.beforeExit
	capturer.beforeExit = function() {
		if (this.active) {
			index.activeAreas++
		}

		return exit.call(this)
	}

	let measured = emit(program, instrumented)
	for (let {seen, root} of files) {
		index.distinct += seen.size
		if (seen.size === 1 && seen.has(root)) {
			index.rootOnlyFiles++
		}
	}
	assert.equal(measured.characters, warm.characters)
	assert.ok(stats.tracking.calls && stats.prepass.calls && stats['scopes enter'].calls)
	let ms = Object.values(stats).reduce((sum, row) => sum + row.selfMs, 0)
	return {summary: ms.toFixed(2) + ' ms instrumented', files: workload.files, index, stats, ms}
}
