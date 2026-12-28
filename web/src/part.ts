import type {Binding, Disposable} from './bindings'


/** Values of Part Callback Parameter. */
export const enum PartCallbackParameterMask {

	/**
	 * To be connected or disconnected from own state change,
	 * but not because of parent component connect or disconnect.
	 *
	 * E.g., for `<lu:if {...}><div :binding />...`, for `:binding`:
	 * - After `<lu:if>` state change, it is true.
	 * - Otherwise no matter whole component connect or disconnect, it's false.
	 */
	FromOwnStateChange = 1,

	/**
	 * If node will be directly inserted or removed from their parent,
	 * this value is true.
	 *
	 * E.g., for `<lu:if {...}><div1 :transition><div2 :transition>...`, after `<lu:if>` state change:
	 * `div1` can play because it is "AsDirectNode".
	 * `div2` can't play because it is not "AsDirectNode".
	 */
	AsDirectNode = 2,

	/**
	 * If node will be inserted or removed directly from their parent,
	 * and it's also a component, this value is true.
	 *
	 * It exists because "AsDirectNode" itself doesn't broadcast to child components,
	 * but if connect or disconnect happens at an outer component, and the child component
	 * itself "AsDirectNode", we should transform it to "AsDirectContextNode" and pass it to
	 * this component, and inside it get transform back to "AsDirectNode" for component node.
	 *
	 * Use it only internally.
	 */
	AsDirectContextNodeInternal = 4,

	/**
	 * If nodes of current part has been connected or disconnected immediately,
	 * this value is true.
	 *
	 * E.g., if any ancestral element was removed directly, or connect manually
	 * immediately, no transition needs to be played.
	 */
	MoveImmediately = 8,
}


/**
 * Component, TemplateSlot, Template, partial Bindings implement it.
 * If a binding needs to implement `Part`, must implement both methods.
 */
export interface Part {

	/**
	 * After node or any ancestral node of current part were inserted into document.
	 *
	 * For component as a part, all data has been assigned,
	 * component has been enqueued to update, but hasn't been updated.
	 * All child parts haven't been updated too.
	 *
	 * For other parts, the part has been totally updated already,
	 * and all child parts (exclude component) has been updated.
	 *
	 * Will also broadcast connect callback recursively to all descendant parts.

	 * - `param`: AND byte operate of `PartCallbackParameterMask`.
	 */
	afterConnectCallback(param: PartCallbackParameterMask | 0): void

	/**
	 * Before node or any ancestral node of current part are going to be removed.
	 * Please note `beforeDisconnectCallback` may be called for multiple times with
	 * same or different parameters.
	 *
	 * Will also broadcast disconnect calling recursively to all descendant parts.
	 *
	 * - `param`: AND byte operate of `PartCallbackParameterMask`.
	 */
	beforeDisconnectCallback(param: PartCallbackParameterMask | 0): Promise<void> | void
}

/** Type of part position. */
export const enum PartConnectedState {

	/** Already disconnected. */
	Disconnected = 0,

	/** In disconnecting. */
	Disconnecting = 1,

	/** Connected. */
	Connected = 2,
}

/** Type of part position. */
export const enum PartPositionType {

	/** All other nodes. */
	Normal = 0,

	/** Use direct child node (not grandchild or other descendants) of template. */
	DirectChildNode = 1,

	/** Use context node. */
	ContextNode = 2,
}


/** Get content slot parameter from component callback parameter. */
export function getComponentSlotParameter(param: PartCallbackParameterMask | 0, isSlotTag: boolean): PartCallbackParameterMask | 0 {

	// Replace `AsDirectNode` to as `AsContextNode` for a component.
	if (param & PartCallbackParameterMask.AsDirectNode && !isSlotTag) {
		param &= ~PartCallbackParameterMask.AsDirectNode
		param |= PartCallbackParameterMask.AsDirectContextNodeInternal
	}

	// Remove `FromOwnStateChange`.
	param &= ~PartCallbackParameterMask.FromOwnStateChange

	return param
}


/** Get part callback parameter by template callback parameter and part position. */
export function getTemplatePartParameter(param: PartCallbackParameterMask | 0, position: PartPositionType): PartCallbackParameterMask | 0 {

	// Removes `AsDirectNode` if is in Direct Position.
	if (param & PartCallbackParameterMask.AsDirectNode) {
		if (position !== PartPositionType.DirectChildNode) {
			param &= ~PartCallbackParameterMask.AsDirectNode
		}
	}

	// If has `AsContextNode` and is in Context Position, replace to `AsDirectNode`.
	if (param & PartCallbackParameterMask.AsDirectContextNodeInternal) {
		param &= ~PartCallbackParameterMask.AsDirectContextNodeInternal

		if (position === PartPositionType.ContextNode) {
			param |= PartCallbackParameterMask.AsDirectNode
		}
	}

	return param
}


/** An individual template range is being inserted or recycled by its owning slot. */
export const DIRECT_PART_CHANGE = PartCallbackParameterMask.FromOwnStateChange | PartCallbackParameterMask.AsDirectNode


/** A positioned connection or a receiver that only needs permanent disposal. */
export type TemplatePart = readonly [Part, PartPositionType] | readonly [Disposable, null]


/** Broadcast disconnects in parallel, preserving synchronous removal when no part waits. */
export function disconnectParts(
	parts: Iterable<TemplatePart>,
	param: PartCallbackParameterMask | 0
): Promise<void> | void {
	let pending: Promise<void>[] | undefined
	
	for (let entry of parts) {
		if (entry[1] === null) {
			continue
		}

		let promise = entry[0].beforeDisconnectCallback(getTemplatePartParameter(param, entry[1]))
		if (promise) {
			(pending ??= []).push(promise)
		}
	}

	if (pending) {
		return Promise.all(pending).then(() => {})
	}
}


/** Bindings can participate in connection changes and permanent cleanup independently. */
type DelegatedBinding = Binding & Partial<Part> & Partial<Disposable>


/** Own a conditional binding independently of its host's physical connection. */
export class PartDelegator<B extends DelegatedBinding = DelegatedBinding> implements Part {

	protected bindingMaker: () => B
	protected onBindingUpdated?(binding: B | null): void

	protected connectedState: PartConnectedState = PartConnectedState.Disconnected

	/** Identity of the current disconnect, invalidated by a reconnect. */
	private pendingDisconnect?: Promise<void>

	protected activated = false
	protected binding: B | null = null

	constructor(bindingMaker: () => B, onUpdated?: (binding: B | null) => void) {
		this.bindingMaker = bindingMaker
		this.onBindingUpdated = onUpdated
	}

	/** Changing a guard also updates the reference stored by a cached template. */
	update(activated: boolean, ...bindParams: any[]) {
		if (activated) {
			if (this.activated) {
				this.updateBinding(bindParams)
				return
			}

			this.binding ??= this.bindingMaker()

			try {
				this.updateBinding(bindParams)
				
				if (this.connectedState === PartConnectedState.Connected) {
					this.connectBinding(DIRECT_PART_CHANGE)
				}
			}
			catch (error) {
				this.releaseBinding()
				throw error
			}

			this.activated = true
			this.onBindingUpdated?.(this.binding)
		}
		else if (this.activated) {
			this.activated = false
			this.deactivateBinding()
		}
	}

	/** Disposal replaces physical disconnection when only the guard changes. */
	protected deactivateBinding() {
		if (this.binding!.dispose) {
			this.releaseBinding()
		}
		else {
			if (this.connectedState === PartConnectedState.Connected) {
				this.disconnectBinding(DIRECT_PART_CHANGE)
			}

			this.onBindingUpdated?.(null)
		}
	}

	/** Drop ownership before publishing the change or running user cleanup. */
	protected releaseBinding() {
		let binding = this.binding!
		this.binding = null
		
		try {
			this.onBindingUpdated?.(null)
		}
		finally {
			binding.dispose?.()
		}
	}

	/** Forward attachment to the current binding. */
	protected connectBinding(param: PartCallbackParameterMask | 0) {
		this.binding!.afterConnectCallback?.(param)
	}

	/** Preserve any asynchronous leave requested by the binding. */
	protected disconnectBinding(param: PartCallbackParameterMask | 0) {
		return this.binding!.beforeDisconnectCallback?.(param)
	}

	/** Call an available update even when the guard is the only argument. */
	protected updateBinding(params: any[]) {
		this.binding!.update?.(...params)
	}

	afterConnectCallback(param: PartCallbackParameterMask | 0) {
		if (this.connectedState === PartConnectedState.Connected) {
			return
		}

		// A binding may synchronously disconnect its host from inside the hook.
		this.pendingDisconnect = undefined
		this.connectedState = PartConnectedState.Connected

		if (this.activated) {
			try {
				this.connectBinding(param | PartCallbackParameterMask.FromOwnStateChange)
			}
			catch (error) {
				this.connectedState = PartConnectedState.Disconnected
				throw error
			}
		}
	}

	beforeDisconnectCallback(param: PartCallbackParameterMask | 0): Promise<void> | void {

		// Already disconnected.
		if (this.connectedState === PartConnectedState.Disconnected) {
			return
		}

		// Must ensure part truly release, so should union `FromOwnStateChange`.
		let promise = this.activated
			? this.disconnectBinding(param | PartCallbackParameterMask.FromOwnStateChange)
			: undefined

		// When disconnecting, also broadcast it internally to pick up the promises.
		if (this.connectedState === PartConnectedState.Disconnecting) {
			return promise
		}

		// Wait for disconnecting.
		else if (promise) {
			this.connectedState = PartConnectedState.Disconnecting
			this.pendingDisconnect = promise

			return promise.then(() => {
				if (this.pendingDisconnect === promise) {
					this.pendingDisconnect = undefined
					this.connectedState = PartConnectedState.Disconnected
				}
			})
		}

		// Immediately disconnected.
		else {
			this.connectedState = PartConnectedState.Disconnected
		}
	}
}
