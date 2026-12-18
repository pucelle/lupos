/** A host binding may be completely static or accept typed updates. */
export interface Binding<A extends any[] = any[]> {

	/** Apply the latest arguments before connection and on subsequent updates. */
	update?(...values: A): void
}


/** Constructor shared by lexical bindings with host-specific target and receiver types. */
export interface BindingConstructor<E, C = unknown, B extends Binding = Binding> {
	new (el: E, context: C, modifiers?: string[]): B
}


/** A part owning resources that require permanent release. */
export interface Disposable {
	dispose(): void
}
