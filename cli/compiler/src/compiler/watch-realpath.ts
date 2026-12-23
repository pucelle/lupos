import type ts from 'typescript'


/** Share exact path lookups across the native and mirror hosts for one synchronous watch build. */
export function withWatchRealpaths(host: Pick<ts.System, 'realpath' | 'setTimeout'>, start: () => void) {
	let realpath = host.realpath?.bind(host)
	if (!realpath) {
		start()
		return
	}

	let paths: Map<string, string> | undefined
	host.realpath = path => {
		if (!paths) {
			return realpath(path)
		}

		let result = paths.get(path)
		if (result === undefined) {
			result = realpath(path)
			paths.set(path, result)
		}

		return result
	}

	// TypeScript builds immediately, then schedules subsequent updates on the host.
	// Leave file events between callbacks uncached, including package and symlink changes.
	let schedule = host.setTimeout?.bind(host)
	if (schedule) {
		host.setTimeout = (callback, ms, ...args) => {
			return schedule((...values) => run(() => callback(...values)), ms, ...args)
		}
	}

	run(start)

	/** Release lookups even when an update throws or reuses the existing builder. */
	function run(update: () => void) {
		let previous = paths
		paths = new Map()

		try {
			update()
		}
		finally {
			paths = previous
		}
	}
}
