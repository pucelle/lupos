type AnimationFrameCallback = (timestamp: number) => void


/** Schedules each callback in its own microtask. */
const RESOLVED = /*#__PURE__*/Promise.resolve()


let idSeed = 1
let currentCallbackMap: Map<number, AnimationFrameCallback> = /*#__PURE__*/new Map()
let nextCallbackMap: Map<number, AnimationFrameCallback> = /*#__PURE__*/new Map()
let nextFrameId: number | null = null
let currentTimestamp: number | null = null

/** The active iterator also prevents a second dispatch when cancellation empties the queue. */
let currentIds: MapIterator<number> | null = null


/** Schedules a callback in the current frame, or the next frame if none is active. */
export function requestCurrent(callback: AnimationFrameCallback): number {
	if (currentTimestamp === null) {
		return requestNext(callback)
	}

	let id = idSeed++
	currentCallbackMap.set(id, callback)

	if (!currentIds) {
		startCallbacks()
	}

	return id
}


/** Schedules a callback for the next animation frame. */
export function requestNext(callback: AnimationFrameCallback): number {
	let id = idSeed++
	nextCallbackMap.set(id, callback)

	if (nextFrameId === null) {
		nextFrameId = requestAnimationFrame(onNextFrame)
	}

	return id
}


/** Cancels a pending callback in either frame. */
export function cancel(id: number) {
	currentCallbackMap.delete(id)
	nextCallbackMap.delete(id)
}


/** Starts a single pass over the live queue after the caller receives its ID. */
function startCallbacks() {
	currentIds = currentCallbackMap.keys()
	RESOLVED.then(runCallback)
}


/** Leaves a microtask between callbacks so earlier work can cancel or append later work. */
function runCallback() {
	let id = currentIds!.next().value
	if (id !== undefined) {
		let callback = currentCallbackMap.get(id)!
		currentCallbackMap.delete(id)

		try {
			callback(currentTimestamp!)
		}
		catch (error) {
			console.error(error)
		}
	}

	if (currentCallbackMap.size) {
		RESOLVED.then(runCallback)
	}
	else {
		currentIds = null
	}
}


/** Opens the frame for additional requests until the next task. */
function onNextFrame(timestamp: number) {
	currentTimestamp = timestamp
	currentCallbackMap = nextCallbackMap
	nextCallbackMap = new Map()
	nextFrameId = null
	startCallbacks()

	setTimeout(endFrame, 0)
}


/** Routes new requests to the next frame. */
function endFrame() {
	currentTimestamp = null
}
