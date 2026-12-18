import ts from 'typescript'
import transform from 'lupos/transformer'
import {emit, median, prepare, runCases} from './transformer-workloads.mjs'


const SAMPLES = 7


if (process.argv[2] === '--worker') {
	console.log(JSON.stringify(benchmark(process.argv[3])))
}
else {
	runCases(import.meta.url, 'benchmark')
}


/** Measure the first transformed emit, then alternate paired warm emits to limit ordering bias. */
function benchmark(id) {
	let {program, files, stats} = prepare(id)
	let cold = measure(program, transform)
	measure(program)
	measure(program, transform)
	let pairs = []
	for (let i = 0; i < SAMPLES; i++) {
		let plain
		let lupos
		if (i % 2 === 0) {
			plain = measure(program)
			lupos = measure(program, transform)
		}
		else {
			lupos = measure(program, transform)
			plain = measure(program)
		}

		pairs.push({
			plainMs: plain.totalMs,
			luposMs: lupos.totalMs,
			directMs: lupos.directMs,
			deltaMs: lupos.totalMs - plain.totalMs,
			otherDeltaMs: lupos.totalMs - plain.totalMs - lupos.directMs,
		})
	}

	let warm = {}
	for (let key of Object.keys(pairs[0])) {
		warm[key] = median(pairs.map(pair => pair[key]))
	}

	// Printing these ASTs separately isolates printer cost from lowering and type erasure.
	let outputs = []
	emit(program, transform, file => outputs.push(file))
	let rawPrintMs = printing(files)
	let transformedPrintMs = printing(outputs)
	let summary = stats.files + ' files, ' + warm.directMs.toFixed(2) + ' ms inside Lupos, '
		+ warm.luposMs.toFixed(2) + ' ms total'
	return {summary, ...stats, cold, warm, pairs, rawPrintMs, transformedPrintMs}
}


/** Time without sampling or per-method wrappers. */
function measure(program, transformer) {
	let start = performance.now()
	let result = emit(program, transformer)
	return {...result, totalMs: performance.now() - start}
}


/** Measure the standalone TypeScript printer on an already constructed tree. */
function printing(files) {
	let printer = ts.createPrinter()
	let samples = []
	for (let i = 0; i < 4; i++) {
		let start = performance.now()
		for (let file of files) {
			printer.printFile(file)
		}
		if (i > 0) {
			samples.push(performance.now() - start)
		}
	}
	return median(samples)
}
