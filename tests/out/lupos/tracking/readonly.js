import { Component } from 'lupos.html';
import { trackGetOne } from "lupos";
export class TestReadonlyModifier extends Component {
    static HydrationHash = "aJsT";
    static SlotContentType = 2;
    prop1 = { value: 'Text' };
    prop2 = { value: 'Text' };
    render() {
        trackGetOne(this.prop1, "value");
        trackGetOne(this, "prop2");
        return this.prop1.value
            + this.prop2.value;
    }
}
export class TestReadonlyProp extends Component {
    static HydrationHash = "7lLI";
    static SlotContentType = 2;
    prop = { value: 'Text' };
    render() {
        trackGetOne(this, "prop");
        return this.prop.value;
    }
}
export class TestReadonlyArrayProp extends Component {
    static HydrationHash = "C32K";
    static SlotContentType = 2;
    prop = [{ value: 'Text1' }];
    render() {
        trackGetOne(this, "prop");
        return this.prop.map(item => item.value).join(' ');
    }
}
