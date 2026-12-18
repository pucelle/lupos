import type {Props} from 'lupos'
import {Component, html} from 'lupos.html'


/** Public input for the component bag. */
class Badge extends Component {
	label = ''
}


/** Property bags on native, static and dynamic component tags. */
export class TestProps extends Component {
	input: Props<HTMLInputElement> | null = null
	badge: Props<Badge> = {}
	Type = Badge

	override render() {
		return html`
			<input :props=${this.input} .value=${'explicit'} />
			<Badge ..label=${'explicit'} :props=${this.badge} />
			<${this.Type} ?:props=${this.input, {label: this.input.title ?? ''}} />
		`
	}

	/** Native bag keys are plain data even when derived from DOM types. */
	changeTitle() {
		if (this.input) {
			this.input.title = 'updated'
		}
	}
}
