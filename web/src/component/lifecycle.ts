import type {EventFirer} from '../events/event-firer'
import {UpdateQueue} from '../queue/update-queue'
import type {Updatable} from '../types'


/** Represents an update target that reports component updates and disconnections. */
type UpdateSource = Updatable & Pick<EventFirer<{
	updated(): void
	'will-disconnect'(): void
}>, 'onMany'>


/** Runs `updated` after this turn's update or `disconnected` if the component disconnects first. */
export function watchComponentUpdate(target: UpdateSource, updated: () => void, disconnected?: () => void) {
	let release: (() => void) | undefined = target.onMany({
		updated: () => finish(updated),
		'will-disconnect': () => finish(disconnected),
	})

	// Observers can still enqueue an update before the next microtask runs.
	if (!UpdateQueue.hasEnqueued(target)) {
		queueMicrotask(() => {
			if (!UpdateQueue.hasEnqueued(target)) {
				finish(updated)
			}
		})
	}

	/** Completes the wait once, even if a nested event or the idle check runs again. */
	function finish(callback?: () => void) {
		if (release) {
			release()
			release = undefined
			callback?.()
		}
	}
}
