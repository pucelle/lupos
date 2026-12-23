//// From https://github.com/microsoft/TypeScript/blob/main/src/compiler/executeCommandLine.ts


import ts from 'typescript'
import * as fs from 'node:fs'
import {setFlagsFromString} from 'node:v8'
import {createDiagnosticReporter, createWatchStatusReporter} from './watch'
import {watchEmbeddedSVGs} from './watch-svg'
import {withWatchRealpaths} from './watch-realpath'
import {hasProperty} from './core'
import {cleanCachedOutputs} from './clean-cache'
import {CompilerDiagnosticModifier, CompilerDiagnosticProviderFactory, ExtendedTransformerFactory, patchHost} from '../patch'


/** Compile the project configured in the current directory. */
const DEFAULT_PROJECTS = ['.']

/** Keep TypeScript's default build settings, including composite project handling. */
const DEFAULT_BUILD_OPTIONS: ts.BuildOptions = {}

/** Allow less heap growth between collections in opt-in watch processes. */
const WATCH_HEAP_GROWTH = '--heap-growing-percent=30'


export function executeCommandLine(
	system: ts.System,
	commandLineArgs: readonly string[],
	transformer: ExtendedTransformerFactory,
	diagnosticProviderFactory?: CompilerDiagnosticProviderFactory
) {
	let cleanCache = commandLineArgs.includes('--cache') || commandLineArgs.includes('-c')
	if (cleanCache) {
		commandLineArgs = commandLineArgs.filter(arg => arg !== '--cache' && arg !== '-c')
	}

	let toESM = commandLineArgs.includes('--esm') || commandLineArgs.includes('-e')
	if (toESM) {
		commandLineArgs = commandLineArgs.filter(arg => arg !== '--esm' && arg !== '-e')
	}

	let embedSVG = commandLineArgs.includes('--svg-embedded') || commandLineArgs.includes('-s')
	if (embedSVG) {
		commandLineArgs = commandLineArgs.filter(arg => arg !== '--svg-embedded' && arg !== '-s')
	}

	let watchMemory = commandLineArgs.includes('--watch-memory')
	if (watchMemory) {
		commandLineArgs = commandLineArgs.filter(arg => arg !== '--watch-memory')
	}

	let commandLine = ts.parseCommandLine(commandLineArgs)
	let pretty = shouldBePretty(system, commandLine.options)
	let diagModifier = new CompilerDiagnosticModifier()
	let reportDiagnostic = createDiagnosticReporter(system, pretty)

	// If there are any errors due to command line parsing and/or
	// setting up localization, report them and quit.
	if (commandLine.errors.length > 0) {
		commandLine.errors.forEach(reportDiagnostic)
		return system.exit(ts.ExitStatus.DiagnosticsPresent_OutputsSkipped)
	}

	if (commandLine.options.version) {
		printVersion(system)
		return system.exit(ts.ExitStatus.Success)
	}

	if (watchMemory && !isWatchSet(commandLine.options)) {
		system.write('--watch-memory requires --watch or -w.' + system.newLine)
		return system.exit(ts.ExitStatus.DiagnosticsPresent_OutputsSkipped)
	}

	// Configuration file name (if any)
	const searchPath = system.getCurrentDirectory()
	let configFileName = ts.findConfigFile(searchPath, fileName => system.fileExists(fileName))

	if (!configFileName) {
		system.write(`Can't find "tsconfig.json" file at directory "${system.getCurrentDirectory()}"` + system.newLine)
		return system.exit(ts.ExitStatus.DiagnosticsPresent_OutputsSkipped)
	}

	if (cleanCache && !cleanCachedOutputs(system, configFileName, reportDiagnostic)) {
		return system.exit(ts.ExitStatus.DiagnosticsPresent_OutputsSkipped)
	}

	const compilerOptions = commandLine.options
	const watchOptions = commandLine.watchOptions

	if (isWatchSet(compilerOptions)) {

		// This V8 setting affects the whole process. Respect explicit Node startup flags.
		if (watchMemory && !process.execArgv.some(arg => /^--heap[-_]growing[-_]percent(?:=|$)/.test(arg))) {
			setFlagsFromString(WATCH_HEAP_GROWTH)
		}

		return performWatchCompilation(
			system,
			reportDiagnostic,
			diagModifier,
			configFileName,
			compilerOptions,
			watchOptions,
			transformer,
			toESM,
			embedSVG,
			diagnosticProviderFactory
		)
	}
	else {
		let exitStatus = performCompilation(
			system,
			reportDiagnostic,
			diagModifier,
			DEFAULT_PROJECTS,
			compilerOptions,
			DEFAULT_BUILD_OPTIONS,
			transformer,
			toESM,
			embedSVG,
			diagnosticProviderFactory
		)

		return system.exit(exitStatus)
	}
}

function printVersion(system: ts.System) {
	let luposPackagePath = __dirname + '/../../../package.json'
	let json = JSON.parse(fs.readFileSync(luposPackagePath).toString('utf-8'))

	system.write('Lupos Compiler Version: ' + json.version
		+ system.newLine + 'TS Version: ' + ts.version
		+ system.newLine
	)
}

function isWatchSet(options: ts.CompilerOptions) {

	// Firefox has Object.prototype.watch
	return options.watch && hasProperty(options, "watch")
}

function performWatchCompilation(
	system: ts.System,
	reportDiagnostic: ts.DiagnosticReporter,
	diagModifier: CompilerDiagnosticModifier,
	configFileName: string,
	compilerOptions: ts.CompilerOptions,
	watchOptions: ts.WatchOptions | undefined,
	transformer: ExtendedTransformerFactory,
	toESM: boolean,
	embedSVG: boolean,
	diagnosticProviderFactory?: CompilerDiagnosticProviderFactory
) {

	// Inspired by https://stackoverflow.com/questions/62026189/typescript-custom-transformers-with-ts-createwatchprogram/62132983
	let watchHost = ts.createWatchCompilerHost(
		configFileName,
		compilerOptions,
		{...system, writeFile: createWatchWriter(system)},
		ts.createEmitAndSemanticDiagnosticsBuilderProgram,
		reportDiagnostic,
		createWatchReporter(system, compilerOptions),
		watchOptions
	)

	let loadSVG = embedSVG && transformer.getEmbeddedSVGPaths
		? watchEmbeddedSVGs(watchHost, transformer.getEmbeddedSVGPaths, reportDiagnostic, system)
		: undefined

	patchHost(watchHost, transformer, toESM, embedSVG, diagModifier, diagnosticProviderFactory, loadSVG, system)

	withWatchRealpaths(watchHost, () => ts.createWatchProgram(watchHost))

	return ts.ExitStatus.Success
}


/** Compare against the actual output so deleted or externally edited files are restored. */
function createWatchWriter(system: ts.System): ts.System['writeFile'] {
	return (fileName, text, bom) => {
		if (!fileName.endsWith('.tsbuildinfo') && system.getFileSize && system.fileExists(fileName)) {
			// TypeScript strips byte order marks when reading. Check the encoded size
			// as well so toggling emitBOM still replaces the file.
			let bytes = Buffer.byteLength(text) + (bom ? 3 : 0)
			if (system.getFileSize(fileName) === bytes && system.readFile(fileName) === text) {
				return
			}
		}

		system.writeFile(fileName, text, bom)
	}
}


function createWatchReporter(
	system: ts.System,
	options: ts.CompilerOptions | ts.BuildOptions
): ts.WatchStatusReporter {
	let pretty = shouldBePretty(system, options)
	return createWatchStatusReporter(system, pretty)
}

function shouldBePretty(system: ts.System, options: ts.CompilerOptions | ts.BuildOptions) {
	if (!options || typeof options.pretty === "undefined") {
		return defaultIsPretty(system)
	}
	return !!options.pretty
}

function defaultIsPretty(system: ts.System) {
	return !!system.writeOutputIsTTY && system.writeOutputIsTTY()
}


function performCompilation(
	system: ts.System,
	reportDiagnostic: ts.DiagnosticReporter,
	diagModifier: CompilerDiagnosticModifier,
	projects: string[],
	compilerOptions: ts.CompilerOptions,
	buildOptions: ts.BuildOptions,
	transformer: ExtendedTransformerFactory,
	toESM: boolean,
	embedSVG: boolean,
	diagnosticProviderFactory?: CompilerDiagnosticProviderFactory
) {
	let buildHost = ts.createSolutionBuilderHost(
		system,
		ts.createEmitAndSemanticDiagnosticsBuilderProgram,
		reportDiagnostic,
		ts.createBuilderStatusReporter(system, shouldBePretty(system, compilerOptions))
	)

	// The solution builder doesn't forward noEmitOnError from its build options.
	if (compilerOptions.noEmitOnError !== undefined) {
		let createProgram = buildHost.createProgram
		buildHost.createProgram = (roots, options, ...rest) => {
			if (options) {
				options.noEmitOnError = compilerOptions.noEmitOnError
			}
			return createProgram(roots, options, ...rest)
		}
	}

	patchHost(buildHost, transformer, toESM, embedSVG, diagModifier, diagnosticProviderFactory)

	let builder = ts.createSolutionBuilder(buildHost, projects, buildOptions)
	return builder.build()
}
