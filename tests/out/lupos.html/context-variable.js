import {} from '../../../web/out';
import { Component } from 'lupos.html';
export class Parent extends Component {
    static HydrationHash = "gxkj";
    prop = 1;
    onConnected() {
        super.onConnected();
        Component.setContextVariable(this, "prop");
    }
    onWillDisconnect() {
        super.onWillDisconnect();
        Component.deleteContextVariables(this);
    }
}
export class Child extends Component {
    static HydrationHash = "mgiF";
    $prop_declared_by = undefined;
    get prop() {
        return this.$prop_declared_by?.["prop"];
    }
    onConnected() {
        super.onConnected();
        this.$prop_declared_by = Component.getContextVariableDeclared(this, "prop");
    }
    onWillDisconnect() {
        super.onWillDisconnect();
        this.$prop_declared_by = undefined;
        Component.deleteContextVariables(this);
    }
}
