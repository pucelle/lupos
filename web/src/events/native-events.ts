import {InternalWeakFirstPairKeysListMap} from '../structs/map-weak'


/** DOM listener with the original identity retained for scoped removal. */
interface NativeListener {

	/** Handler passed by the caller. */
	handler: EventListener

	/** Actual registered callback, possibly wrapping a modifier or once. */
	callback: EventListener

	/** Receiver supplied at registration. */
	scope: any

	/** Native removal must use the original capture flag. */
	capture: boolean

	/** Optional cancellation source. */
	signal?: AbortSignal

	/** Release bookkeeping on abort, including the optional abort listener. */
	abort?: () => void
}


/** The cache does not retain detached targets. */
const LISTENERS = /*#__PURE__*/new InternalWeakFirstPairKeysListMap<EventTarget, string, NativeListener>()


/** Preserve native dispatch for targets and options outside delegation. */
export function addNative(
	el: EventTarget,
	type: string,
	handler: EventListener,
	scope: any,
	boundHandler: EventListener,
	options?: AddEventListenerOptions
) {
	let signal = options?.signal
	if (signal?.aborted) {
		return
	}

	let callback = scope && handler === boundHandler ? handler.bind(scope) : boundHandler
	let listener: NativeListener = {handler, callback, scope, capture: !!options?.capture, signal}

	if (options?.once) {
		listener.callback = function(this: EventTarget, event) {
			unbind(el, type, listener)
			callback.call(this, event)
		}
	}

	el.addEventListener(type, listener.callback, options)
	LISTENERS.add(el, type, listener)

	if (signal) {
		listener.abort = () => unbind(el, type, listener)
		signal.addEventListener('abort', listener.abort, {once: true})
	}
}


/** Remove every matching native listener. */
export function removeNative(el: EventTarget, type: string, handler: unknown, scope: any, capture: boolean) {
	let listeners = LISTENERS.get(el, type)
	if (listeners) {
		for (let i = listeners.length - 1; i >= 0; i--) {
			let listener = listeners[i]

			if ((listener.handler === handler || listener.callback === handler)
				&& (!scope || scope === listener.scope)
				&& listener.capture === capture) {
				unbind(el, type, listener)
			}
		}
	}
}


/** Release both registration and cached identity. */
function unbind(el: EventTarget, type: string, listener: NativeListener) {
	el.removeEventListener(type, listener.callback, listener.capture)
	
	if (listener.abort) {
		listener.signal!.removeEventListener('abort', listener.abort)
	}

	LISTENERS.delete(el, type, listener)
}
