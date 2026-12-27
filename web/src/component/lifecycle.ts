import type {EventFirer} from '../events/event-firer'
import {UpdateQueue} from '../queue/update-queue'
import type {Updatable} from '../types'


/** Lifecycle notifications shared by HTML and Paint components. */
type UpdateSource = Updatable & Pick<EventFirer<{
	updated(): void
	'will-disconnect'(): void
}>, 'onMany'>


/** Wait for this turn's update unless the component disconnects first. */
export function watchComponentUpdate(target: UpdateSource, updated: () => void, disconnected?: () => void) {
	let release: (() => void) | undefined = target.onMany({
		updated: () => finish(updated),
		'will-disconnect': () => finish(disconnected),
	})

	// Give observers a chance to enqueue work before reporting an idle component.
	if (!UpdateQueue.hasEnqueued(target)) {
		queueMicrotask(() => {
			if (!UpdateQueue.hasEnqueued(target)) {
				finish(updated)
			}
		})
	}

	/** Nested dispatch or the idle check may reach an already completed wait. */
	function finish(callback?: () => void) {
		if (release) {
			release()
			release = undefined
			callback?.()
		}
	}
}
