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


/** Represents the propagation controls shared by native and logical events. */
interface ModifierEvent {
	target: unknown
	preventDefault(): void
	stopPropagation(): void
}


/** Represents the actions and filters resolved from modifier names. */
interface ModifierSettings {

	/** The accepted mouse buttons as a bit mask. */
	buttons: number

	/** The required control key combination. */
	control: string | undefined

	/** The accepted wheel direction. */
	wheel: 'up' | 'down' | undefined

	/** Whether the current target must be the event target. */
	self: boolean

	/** Whether to prevent the default action. */
	prevent: boolean

	/** Whether to stop propagation. */
	stop: boolean

	/** Whether to remove the listener after the first match. */
	once: boolean
}


/** The default list when no modifiers are supplied. */
const EMPTY_NAMES: readonly string[] = []


/** Returns whether the saved names match the defaults followed by the new modifiers. */
export function sameNames(
	previous: readonly string[] = EMPTY_NAMES,
	next: readonly string[] = EMPTY_NAMES,
	defaults: readonly string[] = EMPTY_NAMES
): boolean {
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


/** Resolves event modifiers and mouse button aliases into reusable filter settings. */
export function prepare(names: readonly string[]): ModifierSettings {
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


/** Represents the filter settings for one combination of event modifiers. */
export type Prepared = Readonly<ModifierSettings>


/** Represents modifier names with optional precomputed filters. Plain arrays are also valid. */
export interface Names extends ReadonlyArray<string> {

	/** The filter settings shared by all listeners created from this declaration. */
	readonly prepared?: Prepared
}


/** Creates an immutable list of modifier names and filters shared by a static declaration. */
export function prepareStatic(...names: string[]): Names {
	Object.defineProperty(names, 'prepared', {value: Object.freeze(prepare(names))})
	return Object.freeze(names)
}


/** Filters native input and applies matching actions to the logical event. */
export function applyPrepared(el: unknown, event: ModifierEvent, settings: Prepared, input: MouseEvent): boolean {
	if (settings.wheel && !matchesWheel(input as WheelEvent, settings.wheel)) {
		return false
	}

	return matchesMouse(input, settings) && applyActions(el, event, settings)
}


/** Returns whether the wheel movement matches the requested direction. */
function matchesWheel(event: Pick<WheelEvent, 'deltaY'>, direction: string): boolean {
	return event.deltaY < 0 && direction === 'up'
		|| event.deltaY > 0 && direction === 'down'
}


/** Returns whether the mouse input matches the filters. An empty button mask accepts any button. */
function matchesMouse(event: MouseEvent, settings: Prepared): boolean {
	if (settings.control && getControlKeyCode(event) !== settings.control) {
		return false
	}

	return !settings.buttons || event.button >= 0 && event.button <= 2 && !!(settings.buttons & (1 << event.button))
}


/** Applies `prevent` and `stop` after checking the `self` modifier. */
function applyActions(el: unknown, event: ModifierEvent, settings: Prepared): boolean {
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


/** Returns whether the mouse event matches the supplied modifiers. */
export function mouseEventFilter(e: MouseEvent, modifiers: readonly string[]): boolean {
	return matchesMouse(e, prepare(modifiers))
}


/** Returns whether the wheel movement matches the first direction in the modifier list. */
export function wheelEventFilter(e: Pick<WheelEvent, 'deltaY'>, [modifier]: readonly string[]): boolean {
	return matchesWheel(e, modifier)
}


/** Checks `self` and applies the propagation and default-action modifiers. */
export function applyEventModifiers(el: unknown, event: ModifierEvent, modifiers: readonly string[]): boolean {
	return applyActions(el, event, prepare(modifiers))
}
