import {Component, html} from 'lupos.html'


/** A component with adjacent ordinary fields and two kinds of setter. */
export class Dimensions extends Component {

	/** Ordinary inputs can share a write notification. */
	width = 0
	height = 0

	/** Both accessors observe the same backing field. */
	private _size = 0

	get size() {
		return this._size
	}

	set size(value: number) {
		this._size = value
	}

	/** A custom setter must keep its own notification. */
	set offset(value: number) {
		this.height = value + 1
	}
}


/** Compare only consecutive fields with a reusable input and a known target. */
export class InputView extends Component {

	/** A value shared by multiple slots. */
	size = 0

	/** A replacement constructor needs its own comparison reset. */
	Current: typeof Dimensions = Dimensions

	/** One comparison and a grouped notification precede the two setters. */
	fields() {
		return html`<Dimensions .width=${this.size} .height=${this.size} .size=${this.size} .offset=${this.size} />`
	}

	/** A setter between the fields prevents merging across it. */
	separated() {
		return html`<Dimensions .width=${this.size} .offset=${this.size} .height=${this.size} />`
	}

	/** Constructor changes invalidate comparisons independently. */
	dynamic() {
		return html`<${this.Current} .width=${this.size} .height=${this.size} />`
	}
}
