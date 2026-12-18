import type {CompiledTemplateResult} from './template-result-compiled'


/** Identity of one retained template, independent of its physical nodes. */
export abstract class Template<M, C = unknown> {

	/** Creator of this instance. */
	readonly maker: M

	/** Original receiver for all bindings. */
	readonly context: C

	constructor(maker: M, context: C) {
		this.maker = maker
		this.context = context
	}

	/** A different receiver needs new binding closures even for the same literal. */
	canUpdateBy(result: CompiledTemplateResult<M, readonly unknown[], C>) {
		return this.maker === result.maker && this.context === result.context
	}
}
