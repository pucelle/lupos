import { Component } from 'lupos.html';
import { trackGetOne } from "lupos";
export class TestAndOrDoubleQuestionOperators extends Component {
    static HydrationHash = "7cwp";
    prop1 = { value: '1' };
    prop2 = { value: '2' };
    and() {
        trackGetOne(this, "prop1");
        trackGetOne(this.prop1, "value");
        return this.prop1.value && (trackGetOne(this, "prop2"), trackGetOne(this.prop2, "value"), this.prop2.value);
    }
    or() {
        trackGetOne(this, "prop1");
        trackGetOne(this.prop1, "value");
        return this.prop1.value || (trackGetOne(this, "prop2"), trackGetOne(this.prop2, "value"), this.prop2.value);
    }
    qq() {
        trackGetOne(this, "prop1");
        trackGetOne(this.prop1, "value");
        return this.prop1.value ?? (trackGetOne(this, "prop2"), trackGetOne(this.prop2, "value"), this.prop2.value);
    }
    orProp() {
        let $ref_0;
        $ref_0 = this.prop1 || (trackGetOne(this, "prop2"), this.prop2);
        trackGetOne($ref_0, "value");
        trackGetOne(this, "prop1");
        return $ref_0.value;
    }
    andProp() {
        let $ref_0;
        $ref_0 = this.prop1 && (trackGetOne(this, "prop2"), this.prop2);
        trackGetOne($ref_0, "value");
        trackGetOne(this, "prop1");
        return $ref_0.value;
    }
    qqProp() {
        let $ref_0;
        $ref_0 = this.prop1 ?? (trackGetOne(this, "prop2"), this.prop2);
        trackGetOne($ref_0, "value");
        trackGetOne(this, "prop1");
        return $ref_0.value;
    }
}
export class TestTernaryConditionalOperator extends Component {
    static HydrationHash = "KR3b";
    prop1 = undefined;
    prop2 = undefined;
    byProp() {
        trackGetOne(this, "prop1");
        return this.prop1
            ? (trackGetOne(this.prop1, "value"), this.prop1.value) : (trackGetOne(this, "prop2"), this.prop2
            ? (trackGetOne(this.prop2, "value"), this.prop2.value) : '');
    }
    byParenthesizedProp() {
        let $ref_0;
        $ref_0 = this.prop1 ? this.prop1 : (trackGetOne(this, "prop2"), this.prop2);
        trackGetOne($ref_0, "value");
        trackGetOne(this, "prop1");
        return $ref_0.value;
    }
}
