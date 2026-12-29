import {Component, html} from 'lupos.html'


export class TestComponent extends Component {

	prop: number = 1

	testSlotOutlet() {
		return html`<div><slot /></div>`
	}

	testSlotOutletWithContent() {
		return html`<ChildCom><div>Content</div></>`
	}
}

class ChildCom extends Component {
	render() {
		return html`
			<slot />
		`
	}
}