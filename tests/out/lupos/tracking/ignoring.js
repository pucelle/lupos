import { Component, RefBinding, CompiledTemplateResult, TemplateMaker, SlotPosition, HTMLMaker } from 'lupos.html';
import { Observed, trackGet, trackGetDeeply, trackSet } from '../../../../web/out';
import { Computed, trackGetOne, trackSetOne, Watcher, trackGet } from "lupos";
const $html_0 = /*#__PURE__*/ new HTMLMaker("<div></div>");
/*
<root>
    <div :ref=${this.ref} />
</root>
*/ const $template_0 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new RefBinding($node_0, $context, ["el"]);
    $binding_0.update(function (refed) {
        this.ref = refed;
        trackSetOne(this, "ref");
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$binding_0, 1]
        ]
    };
});
export class TestIgnoringStringIndex extends Component {
    static HydrationHash = "dQxX";
    prop = '1';
    ignoreStringIndex() {
        trackGetOne(this, "prop");
        return this.prop[0];
    }
}
export class TestIgnoringPrimitiveEvenObserved {
    ignoreObservedString() {
        let a = '1';
        return a.charAt(0);
    }
}
export class TestIgnoringLifeFunction extends Component {
    static HydrationHash = "cPGr";
    prop;
    constructor() {
        super();
        this.prop = 0;
    }
    onConnected() {
        this.prop = 1;
    }
    onWillDisconnect() {
        this.prop = 2;
    }
}
export class TestIgnoringMethod extends Component {
    static HydrationHash = "OtsX";
    ignoreMethod() {
        return this.anyMethod();
    }
    anyMethod() {
        return 0;
    }
}
export class TestNotIgnoringFnPropertySignature extends Component {
    static HydrationHash = "4lKU";
    member = {
        property: () => 0,
        method() { return 0; }
    };
    notIgnoreFnProperty() {
        trackGetOne(this, "member");
        trackGetOne(this.member, "property");
        return this.member.property() + this.member.method();
    }
}
export class TestIgnoringInternalMethods extends Component {
    static HydrationHash = "xdYG";
    prop1 = [1, 2];
    prop2 = new Map([[1, 2]]);
    ignoreArrayMethods() {
        let prop1 = this.prop1;
        trackGet(this, "prop1", "prop2");
        trackGetOne(prop1, "");
        trackGetOne(this.prop2, "");
        return prop1.join('')
            + this.prop2.get(1);
    }
}
export class TestIgnoringNothingReturnedMethod extends Component {
    static HydrationHash = "M6eX";
    prop = 1;
    nothingReturnedMethod() {
        this.prop;
    }
    async nothingReturnedAsyncMethod() {
        this.prop;
    }
}
export class TestIgnoringReadonlyPrivate extends Component {
    static HydrationHash = "-ipz";
    prop = 1;
    propList = [];
    propMap = new Map();
    readMethod() {
        return this.prop;
    }
    /** Eliminate get-only private tracking for literal bracket access as well. */
    readElementMethod() {
        return this['prop'];
    }
    destructedReadMethod() {
        let { prop } = this;
        trackGetOne(this, "prop");
        return prop;
    }
    readListMethod(index) {
        trackGetOne(this.propList, index);
        return this.propList[index];
    }
    readMapMethod() {
        trackGetOne(this.propMap, "");
        return this.propMap.keys();
    }
    readMapMethodByOf() {
        let items = [];
        for (let [key] of this.propMap) {
            items.push(key);
        }
        trackGetOne(this.propMap, "");
        return items;
    }
}
export class TestIgnoringWriteonlyPrivate extends Component {
    static HydrationHash = "ILLx";
    prop = 1;
    propList = [];
    propMap = new Map();
    readToAvoidNeverReadDiagnostic() {
        this.prop;
    }
    writeMethod() {
        this.prop = 2;
    }
    writeListMethod(index, value) {
        this.propList[index] = value;
        trackSetOne(this.propList, index);
    }
    writeMapMethod() {
        this.propMap.clear();
        trackSetOne(this.propMap, "");
    }
}
export class TestIgnoringOfPrivateComputedProperty extends Component {
    static HydrationHash = "puEL";
    prop = 1;
    onCreated() {
        super.onCreated();
        this.$computedProp_computer = new Computed(this.$compute_computedProp, this.$reset_computedProp, this);
    }
    onConnected() {
        super.onConnected();
        this.$computedProp_computer.connect();
    }
    onWillDisconnect() {
        super.onWillDisconnect();
        this.$computedProp_computer.disconnect();
    }
    readMethod() {
        trackGetOne(this, "computedProp");
        return this.computedProp;
    }
    $compute_computedProp() {
        return this.prop;
    }
    get computedProp() {
        trackGetOne(this, "computedProp");
        return this.$computedProp_computer.get();
    }
    $reset_computedProp() {
        trackSetOne(this, "computedProp");
    }
}
export class TestIgnoringNonPrimitiveObject extends Component {
    static HydrationHash = "pQgT";
    el = document.body;
    read() {
        trackGetOne(this, "el");
        return this.el.style.display;
    }
    write() {
        this.el.style.display = '';
    }
}
export class TestIgnoringCustomTracked extends Component {
    static HydrationHash = "LB_-";
    prop = 1;
    read() {
        trackGet(this, '');
        return this.prop;
    }
    write() {
        trackSet(this, '');
        this.prop = 1;
    }
    /** Deep tracking must not suppress automatic property reads in the same method. */
    deepRead() {
        trackGetDeeply(this);
        trackGetOne(this, "prop");
        return this.prop;
    }
    /** Deep tracking must not suppress automatic property writes in the same method. */
    deepWrite() {
        trackGetDeeply(this);
        this.prop = 2;
        trackSetOne(this, "prop");
    }
    /** Manual tracking in an IIFE must not disable the enclosing method. */
    nestedArrow() {
        void (() => {
            trackGet(this, '');
        })();
        trackGetOne(this, "prop");
        return this.prop;
    }
    /** A callback's manual reads only suppress automatic tracking in that callback. */
    nestedFunctionExpression() {
        let read = function () {
            trackGet(this, '');
            return this.prop;
        };
        trackGetOne(this, "prop");
        return read.call(this) + this.prop;
    }
    /** Named function declarations also form independent manual-tracking scopes. */
    nestedFunctionDeclaration() {
        /** Read a value with explicitly supplied dependencies. */
        function read(value) {
            trackGet(value, '');
            return value.value;
        }
        trackGetOne(this, "prop");
        return read({ value: this.prop });
    }
    /** A callback's manual writes must not suppress the enclosing assignment. */
    nestedWrite() {
        let write = () => {
            trackSet(this, '');
            this.prop = 2;
        };
        write();
        this.prop = 1;
        trackSetOne(this, "prop");
    }
    /** Blocks in the same function must still participate in manual-tracking detection. */
    manualInBlock(enabled) {
        if (enabled) {
            trackGet(this, '');
        }
        return this.prop;
    }
}
export class TestPreventIgnoringWatcherGetter extends Component {
    static HydrationHash = "Ygwa";
    static SlotContentType = 0;
    ref;
    onCreated() {
        super.onCreated();
        this.$read_watcher = new Watcher(function () { trackGetOne(this, "ref"); return this.ref; }, this.read, this);
    }
    onConnected() {
        super.onConnected();
        this.$read_watcher.connect();
    }
    onWillDisconnect() {
        super.onWillDisconnect();
        this.$read_watcher.disconnect();
    }
    render() {
        return new CompiledTemplateResult($template_0, [], this);
    }
    read(prop) {
        prop;
    }
}
