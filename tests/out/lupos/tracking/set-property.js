import { Component } from 'lupos.html';
import { trackSetOne, trackSet } from "lupos";
export class TestNormalProp extends Component {
    static HydrationHash = "ixWJ";
    prop = 1;
    setProp() {
        this.prop = 1;
        trackSetOne(this, "prop");
    }
}
export class TestElementProp extends Component {
    static HydrationHash = "BQ9Q";
    prop = 1;
    setProp() {
        let prop = 'prop';
        this['prop'] = 1;
        this[prop] = 1;
        trackSet(this, "prop", prop);
    }
}
export class TestObjectProp extends Component {
    static HydrationHash = "Cgss";
    prop = { value: 1 };
    setProp() {
        this.prop.value = 1;
        trackSetOne(this.prop, "value");
    }
}
export class TestDeconstructAssignment extends Component {
    static HydrationHash = "656D";
    list = [];
    prop = {};
    array() {
        [this.prop] = [{ value: 2 }];
        trackSetOne(this, "prop");
    }
    object() {
        ({ prop: this.prop } = { prop: { value: 2 } });
        trackSetOne(this, "prop");
    }
    spreadArray() {
        [...this.list] = [2];
        trackSetOne(this.list, "");
    }
    spreadObject() {
        ({ ...this.prop } = { value: 1 });
        trackSetOne(this.prop, "");
    }
}
export class TestRepetitiveProp extends Component {
    static HydrationHash = "JkpL";
    prop = { value: 1 };
    setProp() {
        this.prop.value = 1;
        this.prop.value = 2;
        this.prop["value"] = 1;
        this.prop['value'] = 2;
        trackSetOne(this.prop, "value");
    }
}
export class TestGroupedProp extends Component {
    static HydrationHash = "n653";
    prop1 = { value1: 1, value2: 2 };
    prop2 = { value: 1 };
    setProp() {
        this.prop1.value1 = 1;
        this.prop1.value2 = 2;
        this.prop2.value = 1;
        trackSet(this.prop1, "value1", "value2");
        trackSetOne(this.prop2, "value");
    }
}
export class TesOperators extends Component {
    static HydrationHash = "7Ndz";
    prop = 1;
    plusEquals() {
        this.prop += 1;
        trackSetOne(this, "prop");
    }
    minusEquals() {
        this.prop -= 1;
        trackSetOne(this, "prop");
    }
    asteriskEquals() {
        this.prop *= 1;
        trackSetOne(this, "prop");
    }
    asteriskAsteriskEquals() {
        this.prop **= 1;
        trackSetOne(this, "prop");
    }
    slashEquals() {
        this.prop /= 1;
        trackSetOne(this, "prop");
    }
    percentEquals() {
        this.prop %= 1;
        trackSetOne(this, "prop");
    }
    lessThanLessThanEquals() {
        this.prop <<= 1;
        trackSetOne(this, "prop");
    }
    greaterThanGreaterThanEquals() {
        this.prop >>= 1;
        trackSetOne(this, "prop");
    }
    ampersandEquals() {
        this.prop &= 1;
        trackSetOne(this, "prop");
    }
    ampersandAmpersandEquals() {
        this.prop && (this.prop = 1, trackSetOne(this, "prop"));
    }
    barEquals() {
        this.prop |= 1;
        trackSetOne(this, "prop");
    }
    barBarEquals() {
        this.prop || (this.prop = 1, trackSetOne(this, "prop"));
    }
    questionEquals() {
        this.prop ?? (this.prop = 1, trackSetOne(this, "prop"));
    }
    caretEquals() {
        this.prop ^= 1;
        trackSetOne(this, "prop");
    }
    plusPlusPrefix() {
        ++this.prop;
        trackSetOne(this, "prop");
    }
    minusMinusPrefix() {
        --this.prop;
        trackSetOne(this, "prop");
    }
    plusPlusPostfix() {
        this.prop++;
        trackSetOne(this, "prop");
    }
    minusMinusPostfix() {
        this.prop--;
        trackSetOne(this, "prop");
    }
}
export class TestDelete extends Component {
    static HydrationHash = "bLB2";
    prop = {};
    deleteProperty() {
        delete this.prop.sub;
        trackSetOne(this.prop, "sub");
    }
}
export class TestObjectAPIs extends Component {
    static HydrationHash = "hlXS";
    prop = { value: 1 };
    assign() {
        trackSetOne(this.prop, "");
        return Object.assign(this.prop, { value: 2 });
    }
}
export class TestNew extends Component {
    static HydrationHash = "RbeN";
    prop = 1;
    getInstance() {
        return this;
    }
}
let com = new TestNew();
com.prop = 1;
let com2 = com.getInstance();
com2.prop = 2;
