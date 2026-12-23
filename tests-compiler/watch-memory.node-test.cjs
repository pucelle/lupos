const assert = require('node:assert/strict')
const test = require('node:test')
const v8 = require('node:v8')
const ts = require('typescript')
const {executeCommandLine} = require('../cli/compiler/out/compiler')


test('watch heap tuning requires explicit opt-in and respects Node startup flags', t => {
	let flags = []
	t.mock.method(v8, 'setFlagsFromString', flag => flags.push(flag))

	// Stop at the startup message, before TypeScript creates any file watchers.
	let stop = new Error('watch started')
	let log = ''
	let system = {
		...ts.sys,
		fileExists: () => true,
		clearScreen: undefined,
		write(message) {
			if (message.includes('Starting compilation')) {
				throw stop
			}

			log += message
		},
		exit: code => code,
	}

	let previous = process.execArgv
	t.after(() => process.execArgv = previous)
	process.execArgv = []

	for (let args of [['--watch-memory'], ['--watch', 'false', '--watch-memory']]) {
		log = ''
		assert.equal(executeCommandLine(system, args), ts.ExitStatus.DiagnosticsPresent_OutputsSkipped)
		assert.match(log, /requires --watch/)
	}

	assert.throws(() => executeCommandLine(system, ['-w']), stop)
	assert.deepEqual(flags, [])

	assert.throws(() => executeCommandLine(system, ['--watch', '--watch-memory']), stop)
	assert.deepEqual(flags, ['--heap-growing-percent=30'])

	for (let arg of ['--heap-growing-percent=45', '--heap_growing_percent=50']) {
		process.execArgv = [arg]
		assert.throws(() => executeCommandLine(system, ['-w', '--watch-memory']), stop)
		assert.equal(flags.length, 1)
	}
})
