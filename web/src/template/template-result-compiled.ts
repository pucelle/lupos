/** A compiled literal carries its maker, evaluated inputs and original receiver. */
export class CompiledTemplateResult<M, V extends readonly unknown[] = readonly unknown[], C = unknown> {

	/** Hoisted code for this literal. */
	readonly maker: M

	/** Expressions evaluated by the rendering owner. */
	readonly values: V

	/** Receiver for callbacks and part of template identity. */
	readonly context: C

	constructor(maker: M, values: V, context: C) {
		this.maker = maker
		this.values = values
		this.context = context
	}
}
