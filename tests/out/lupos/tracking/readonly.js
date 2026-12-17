import { Component } from 'lupos.html';
import { trackGet } from "lupos";
export class TestReadonlyModifier extends Component {
    static HydrationHash = "9882";
    static SlotContentType = 2;
    prop1 = { value: 'Text' };
    prop2 = { value: 'Text' };
    render() {
        trackGet(this.prop1, "value");
        trackGet(this, "prop2");
        return this.prop1.value
            + this.prop2.value;
    }
}
export class TestReadonlyProp extends Component {
    static HydrationHash = "w8AK";
    static SlotContentType = 2;
    prop = { value: 'Text' };
    render() {
        trackGet(this, "prop");
        return this.prop.value;
    }
}
export class TestReadonlyArrayProp extends Component {
    static HydrationHash = "2qQY";
    static SlotContentType = 2;
    prop = [{ value: 'Text1' }];
    render() {
        trackGet(this, "prop");
        return this.prop.map(item => item.value).join(' ');
    }
}
