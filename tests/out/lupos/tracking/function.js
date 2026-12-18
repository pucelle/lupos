import { Component } from 'lupos.html';
import { trackSetOne, trackGetOne, trackGet } from "lupos";
export class TestFunction extends Component {
    static HydrationHash = "yAvx";
    prop = 0;
    list = [{ value: 1 }];
    testInstantlyRun() {
        let value = this.list.map(item => item.value)[0];
        this.prop = value;
        trackSetOne(this, "prop");
    }
    testNonInstantlyRun() {
        let getValue = () => {
            trackGetOne(this, "list");
            trackGetOne(this.list, "");
            return this.list.map(item => {
                trackGetOne(item, "value");
                return item.value;
            })[0];
        };
        this.prop = getValue();
        trackSetOne(this, "prop");
    }
    testArrowFunctionBlockBody() {
        return () => {
            trackGetOne(this, "prop");
            return this.prop === 0 ? 0 : 1;
        };
    }
    testArrowFunctionNonBlockBody() {
        return () => {
            trackGetOne(this, "prop");
            return this.prop === 0 ? 0 : 1;
        };
    }
    testParameterWithDefaultValue(p = this.prop) {
        trackGet(this, "prop", "list");
        trackGetOne(this.list, "");
        return p + this.list.length;
    }
    testParameterWithDeepDefaultValue(p = this.prop ?? 0) {
        trackGet(this, "prop", "list");
        trackGetOne(this.list, "");
        return p + this.list.length;
    }
    async asyncSetProps(prop) {
        await Promise.resolve();
        this.prop = prop;
        trackSetOne(this, "prop");
    }
}
