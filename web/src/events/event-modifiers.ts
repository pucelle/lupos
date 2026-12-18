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


/** Filter mouse event by mouse button. */
export function mouseEventFilter(e: MouseEvent, modifiers: readonly string[]): boolean {
	let controlKey = modifiers.find(m => m.endsWith('+'))
	if (controlKey && getControlKeyCode(e) !== controlKey) {
		return false
	}

	let filtered = false
	for (let name of modifiers) {
		if (Object.hasOwn(BUTTON_NAME_MODIFIERS, name)) {
			filtered = true
			if (BUTTON_NAME_MODIFIERS[name as keyof typeof BUTTON_NAME_MODIFIERS] === e.button) {
				return true
			}
		}
	}

	return !filtered
}


/** Filter wheel event by wheel delta value. */
export function wheelEventFilter(e: Pick<WheelEvent, 'deltaY'>, [modifier]: readonly string[]) {
	return (e.deltaY < 0) && modifier === 'up'
		|| (e.deltaY > 0) && modifier === 'down'
}


/** Apply propagation and default-action modifiers only after the event passes its filters. */
export function applyEventModifiers(
	el: unknown,
	event: {target: unknown, preventDefault(): void, stopPropagation(): void},
	modifiers: readonly string[]
) {
	if (modifiers.includes('self') && event.target !== el) {
		return false
	}
	
	if (modifiers.includes('prevent')) {
		event.preventDefault()
	}

	if (modifiers.includes('stop')) {
		event.stopPropagation()
	}
	return true
}
