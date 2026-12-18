import {Component, html} from 'lupos.html'


/** The component emitter shares a name with a native DOM event. */
class Control extends Component<{click: (id: number) => void}> {}


/** Both event sources remain available on a single component tag. */
export class TestNative extends Component {

	/** Use the host element for native handlers and the emitter for component events. */
	override render() {
		return html`<Control
			@click.native.stop=${e => e.clientX}
			@keydown.native=${e => e.key}
			@mouseup=${e => e.button}
			@@click=${id => id.toFixed()}
		/>`
	}
}
