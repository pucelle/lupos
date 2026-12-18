/** Create a detached template with optional host-specific initialization data. */
export interface TemplateMaker<T, C = unknown, A = never> {

	/** Create an independent instance for the supplied receiver. */
	make(context: C, argument?: A): T
}
