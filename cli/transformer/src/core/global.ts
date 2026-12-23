import ts from 'typescript'
import {CompilerDiagnosticModifier, TransformerExtras} from '../../../compiler/out/patch'
import {helperOfContext, TemplateSlotPlaceholder} from '../lupos-ts-module'
import {createTransformSessionStateKey, TransformSession} from './transform-session'
import {createTemplateTypeQuery} from '../mirror-provider/template-type-query'


/** Mutable state shared by every source file in one transformer invocation. */
export class TransformContext {

	readonly program: ts.Program
	readonly compileToESM: boolean
	readonly embedSVG: boolean
	readonly loadSVG?: TransformerExtras['loadSVG']
	readonly compilerDiagnosticModifier: CompilerDiagnosticModifier
	readonly factory: ts.NodeFactory
	readonly transformationContext: ts.TransformationContext
	readonly helper: ReturnType<typeof helperOfContext>

	constructor(context: ts.TransformationContext, extras: TransformerExtras) {
		this.transformationContext = context
		this.factory = context.factory
		this.compileToESM = extras.compileToESM
		this.embedSVG = extras.embedSVG
		this.loadSVG = extras.loadSVG
		this.program = extras.program.getProgram()
		this.compilerDiagnosticModifier = extras.compilerDiagnosticModifier

		this.helper = helperOfContext(ts, this.program)
		this.helper.types.setTemplateTypeQuery(createTemplateTypeQuery(this.program))
	}
}


export let transformContext: TransformContext
export let transformSession: TransformSession


/** Define a lazy state accessor whose contents belong to the active source file. */
export function defineSessionState<T>(name: string, create: () => T) {
	let key = createTransformSessionStateKey<T>(name)
	return () => transformSession.getState(key, create)
}


/** After enter the transformer. */
export function setTransformContext(context: ts.TransformationContext, extras: TransformerExtras) {
	transformContext = new TransformContext(context, extras)
	TemplateSlotPlaceholder.initialize(ts)
}


/** After entering each source file. */
export function createTransformSession(file: ts.SourceFile): TransformSession {
	transformSession = new TransformSession(file)

	return transformSession
}
