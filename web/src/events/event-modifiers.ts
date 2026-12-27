import {getControlKeyCode} from './event-keys'


/** Modifiers to filter click events. */
export const BUTTON_NAME_MODIFIERS = {
	left: 0,
	middle: 1,
	right: 2,
	main: 0,
	auxiliary: 1,
	secondary: 2,
}


/** Logical and native dispatch share the same propagation contract. */
interface ModifierEvent {
	target: unknown
	preventDefault(): void
	stopPropagation(): void
}


/** Default for omitted modifier lists. */
const EMPTY_NAMES: readonly string[] = []


/** Compare a saved registration with its fixed and dynamic modifiers without concatenating them. */
export function sameNames(
	previous: readonly string[] = EMPTY_NAMES,
	next: readonly string[] = EMPTY_NAMES,
	defaults: readonly string[] = EMPTY_NAMES
) {
	if (!defaults.length && previous === next) {
		return true
	}

	let prefix = defaults.length
	if (previous.length !== prefix + next.length) {
		return false
	}

	for (let i = 0; i < previous.length; i++) {
		if (previous[i] !== (i < prefix ? defaults[i] : next[i - prefix])) {
			return false
		}
	}

	return true
}


/** Resolve registration-time names once, including aliases for the same button. */
export function prepare(names: readonly string[]) {
	let buttons = 0
	
	for (let name of names) {
		if (Object.hasOwn(BUTTON_NAME_MODIFIERS, name)) {
			buttons |= 1 << BUTTON_NAME_MODIFIERS[name as keyof typeof BUTTON_NAME_MODIFIERS]
		}
	}

	return {
		buttons,
		control: names.find(name => name.endsWith('+')),
		wheel: names.find(name => name === 'up' || name === 'down'),
		self: names.includes('self'),
		prevent: names.includes('prevent'),
		stop: names.includes('stop'),
		once: names.includes('once'),
	}
}


/** Reusable settings for one listener configuration. */
export type Prepared = Readonly<ReturnType<typeof prepare>>


/** Compiled lists carry their filters. Plain arrays from older templates remain valid. */
export interface Names extends ReadonlyArray<string> {

	/** Only the static declaration owns these settings, never its listener state. */
	readonly prepared?: Prepared
}


/** Share one immutable list per static declaration without changing the event tuple format. */
export function prepareStatic(...names: string[]): Names {
	Object.defineProperty(names, 'prepared', {value: Object.freeze(prepare(names))})
	return Object.freeze(names)
}


/** Filter native input before applying actions to the logical receiver. */
export function applyPrepared(el: unknown, event: ModifierEvent, settings: Prepared, input: MouseEvent) {
	if (settings.wheel && !matchesWheel(input as WheelEvent, settings.wheel)) {
		return false
	}

	return matchesMouse(input, settings) && applyActions(el, event, settings)
}


/** Resolve wheel direction without allocating a modifier list during dispatch. */
function matchesWheel(event: Pick<WheelEvent, 'deltaY'>, direction: string) {
	return event.deltaY < 0 && direction === 'up'
		|| event.deltaY > 0 && direction === 'down'
}


/** An empty button mask accepts every button. */
function matchesMouse(event: MouseEvent, settings: Prepared) {
	if (settings.control && getControlKeyCode(event) !== settings.control) {
		return false
	}

	return !settings.buttons || event.button >= 0 && event.button <= 2 && !!(settings.buttons & (1 << event.button))
}


/** Self must match before either action can affect propagation. */
function applyActions(el: unknown, event: ModifierEvent, settings: Prepared) {
	if (settings.self && event.target !== el) {
		return false
	}

	if (settings.prevent) {
		event.preventDefault()
	}

	if (settings.stop) {
		event.stopPropagation()
	}

	return true
}


/** Filter mouse input supplied with an unprepared modifier list. */
export function mouseEventFilter(e: MouseEvent, modifiers: readonly string[]) {
	return matchesMouse(e, prepare(modifiers))
}


/** Filter wheel input by the first supplied direction. */
export function wheelEventFilter(e: Pick<WheelEvent, 'deltaY'>, [modifier]: readonly string[]) {
	return matchesWheel(e, modifier)
}


/** Apply only the propagation and default-action modifiers. */
export function applyEventModifiers(el: unknown, event: ModifierEvent, modifiers: readonly string[]) {
	return applyActions(el, event, prepare(modifiers))
}
