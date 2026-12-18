import { Observed, Connectable, getIncrementalId } from '../../../web/out';
import { Component } from 'lupos.html';
import { Computed, trackGetOne, trackSetOne, AsyncComputed, Effector, Watcher, MultiWatcher } from "lupos";
export class TestComputed extends Component {
    static HydrationHash = "Kb9r";
    prop = 1;
    $compute_prop2() {
        trackGetOne(this, "prop");
        return this.prop + 1;
    }
    get prop2() {
        trackGetOne(this, "prop2");
        return this.$prop2_computer.get();
    }
    $reset_prop2() {
        trackSetOne(this, "prop2");
    }
    onCreated() {
        super.onCreated();
        this.$prop2_computer = new Computed(this.$compute_prop2, this.$reset_prop2, this);
    }
    onConnected() {
        super.onConnected();
        this.$prop2_computer.connect();
    }
    onWillDisconnect() {
        super.onWillDisconnect();
        this.$prop2_computer.disconnect();
    }
}
export class TestComputedDerived extends TestComputed {
    static HydrationHash = "xdQ5";
    $compute_prop2() {
        trackGetOne(this, "prop");
        return this.prop + 2;
    }
}
export class TestAsyncComputed extends Component {
    static HydrationHash = "ZMqd";
    async $compute_prop() {
        await Promise.resolve();
        return 1;
    }
    get prop() {
        trackGetOne(this, "prop");
        return this.$prop_asyncComputer.get() ?? 0;
    }
    $reset_prop() {
        trackSetOne(this, "prop");
    }
    async $compute_propContinuous() {
        await Promise.resolve();
        return 1;
    }
    get propContinuous() {
        trackGetOne(this, "propContinuous");
        return this.$propContinuous_asyncComputer.get() ?? 0;
    }
    $reset_propContinuous() {
        trackSetOne(this, "propContinuous");
    }
    onCreated() {
        super.onCreated();
        this.$prop_asyncComputer = new AsyncComputed(this.$compute_prop, this.$reset_prop, this);
        this.$propContinuous_asyncComputer = new AsyncComputed(this.$compute_propContinuous, this.$reset_propContinuous, this, { continuous: true });
    }
    onConnected() {
        super.onConnected();
        this.$prop_asyncComputer.connect();
        this.$propContinuous_asyncComputer.connect();
    }
    onWillDisconnect() {
        super.onWillDisconnect();
        this.$prop_asyncComputer.disconnect();
        this.$propContinuous_asyncComputer.disconnect();
    }
}
export class TestEffect extends Component {
    static HydrationHash = "Iq-I";
    propRead = 1;
    propWrite = 1;
    onCreated() {
        super.onCreated();
        this.$onPropChangeEffect_effector = new Effector(this.onPropChangeEffect, this);
    }
    onConnected() {
        super.onConnected();
        this.$onPropChangeEffect_effector.connect();
    }
    onWillDisconnect() {
        super.onWillDisconnect();
        this.$onPropChangeEffect_effector.disconnect();
    }
    onPropChangeEffect() {
        this.propWrite = this.propRead;
        trackGetOne(this, "propRead");
        trackSetOne(this, "propWrite");
    }
}
export class TestEffectDerived extends TestEffect {
    static HydrationHash = "I3yq";
    onPropChangeEffect() {
        this.propWrite = this.propRead + 1;
        trackGetOne(this, "propRead");
        trackSetOne(this, "propWrite");
    }
}
export class TestWatchProperty extends Component {
    static HydrationHash = "Euaa";
    prop = 1;
    onCreated() {
        super.onCreated();
        this.$onPropChange_watcher = new Watcher(function () {
            trackGetOne(this, 'prop');
            return this.prop;
        }, this.onPropChange, this);
    }
    onConnected() {
        super.onConnected();
        this.$onPropChange_watcher.connect();
    }
    onWillDisconnect() {
        super.onWillDisconnect();
        this.$onPropChange_watcher.disconnect();
    }
    onPropChange(prop) {
        console.log(prop);
    }
}
export class TestWatchPropertyDerived extends TestWatchProperty {
    static HydrationHash = "M4ny";
    onPropChange(prop) {
        console.log(prop + 1);
    }
}
export class TestWatchCallback extends Component {
    static HydrationHash = "0sj-";
    prop = 1;
    onCreated() {
        super.onCreated();
        this.$onPropChange_watcher = new Watcher(function () { trackGetOne(this, "prop"); return this.prop; }, this.onPropChange, this);
    }
    onConnected() {
        super.onConnected();
        this.$onPropChange_watcher.connect();
    }
    onWillDisconnect() {
        super.onWillDisconnect();
        this.$onPropChange_watcher.disconnect();
    }
    onPropChange(prop) {
        console.log(prop);
    }
}
export class TestWatchCallbackDerived extends TestWatchCallback {
    static HydrationHash = "3pfI";
    onPropChange(prop) {
        console.log(prop + 1);
    }
}
export class TestWatchMulti extends Component {
    static HydrationHash = "feXN";
    prop1 = 1;
    prop2 = 2;
    onCreated() {
        super.onCreated();
        this.$onPropsChange_multiWatcher = new MultiWatcher([
            function () {
                trackGetOne(this, 'prop1');
                return this.prop1;
            },
            function () { trackGetOne(this, "prop2"); return this.prop2; }
        ], this.onPropsChange, this, { immediate: true });
    }
    onConnected() {
        super.onConnected();
        this.$onPropsChange_multiWatcher.connect();
    }
    onWillDisconnect() {
        super.onWillDisconnect();
        this.$onPropsChange_multiWatcher.disconnect();
    }
    onPropsChange([prop1, prop2]) {
        console.log(prop1, prop2);
    }
}
export class TestObservedImplemented {
    /** Order observers by instance creation. */
    iid = getIncrementalId();
    prop = 1;
    onCreated() {
        this.$onPropChangeEffect_effector = new Effector(this.onPropChangeEffect, this);
    }
    onConnected() {
        this.$onPropChangeEffect_effector.connect();
    }
    onWillDisconnect() {
        this.$onPropChangeEffect_effector.disconnect();
    }
    onPropChangeEffect() {
        console.log(this.prop);
        trackGetOne(this, "prop");
    }
}
export class TestConnectable {
    /** Order observers by instance creation. */
    iid = getIncrementalId();
    prop = 1;
    onCreated() {
        this.$onPropChangeEffect_effector = new Effector(this.onPropChangeEffect, this);
    }
    onConnected() {
        this.$onPropChangeEffect_effector.connect();
    }
    onWillDisconnect() {
        this.$onPropChangeEffect_effector.disconnect();
    }
    onPropChangeEffect() {
        console.log(this.prop);
        trackGetOne(this, "prop");
    }
}
export class TestConnectableAsProperty {
    /** Order observers by instance creation. */
    iid = getIncrementalId();
    prop = new TestConnectable();
    propNoInitializer;
    onCreated() {
        this.prop.onCreated();
    }
    onConnected() {
        this.prop.onConnected();
    }
    onWillDisconnect() {
        this.prop.onWillDisconnect();
    }
}
