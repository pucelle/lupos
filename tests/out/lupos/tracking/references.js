import { Component } from 'lupos.html';
import { trackGetOne } from "lupos";
let $ref_0;
export class TestRef extends Component {
    static HydrationHash = "g2GW";
    prop = { value: 1 };
    getProp() {
        trackGetOne(this, "prop");
        return this.prop;
    }
    getNextProp(_value) {
        trackGetOne(this, "prop");
        return this.prop;
    }
    doubleVariableDeclarationRef() {
        let i = this.prop.value, $ref_0 = this.getNextProp(i), j = $ref_0.value;
        trackGetOne(this, "prop");
        trackGetOne(this.prop, "value");
        trackGetOne($ref_0, "value");
        return j;
    }
    normalRef() {
        let $ref_0;
        $ref_0 = this.getProp();
        trackGetOne($ref_0, "value");
        return $ref_0.value;
    }
    *yieldRef() {
        let $ref_0;
        $ref_0 = this.getProp();
        trackGetOne($ref_0, "value");
        yield $ref_0.value;
    }
    ifRef() {
        let $ref_0;
        $ref_0 = this.getProp();
        trackGetOne($ref_0, "value");
        if ($ref_0.value) {
            return true;
        }
        return 0;
    }
    elseIfRef() {
        let $ref_0;
        if (Boolean(1)) {
            return true;
        }
        else {
            $ref_0 = this.getProp();
            trackGetOne($ref_0, "value");
            if ($ref_0.value) {
                return true;
            }
        }
        return 0;
    }
    multipleConditionalRef() {
        let $ref_0, $ref_1, $ref_2;
        $ref_0 = this.getProp();
        trackGetOne($ref_0, "value");
        return $ref_0.value
            ? ($ref_1 = this.getNextProp(0), trackGetOne($ref_1, "value"), $ref_1.value
                ? 1
                : 2) : ($ref_2 = this.getNextProp(1), trackGetOne($ref_2, "value"), $ref_2.value
            ? 3
            : 4);
    }
    multipleBinaryRef() {
        let $ref_0, $ref_1, $ref_2;
        $ref_0 = this.getProp();
        trackGetOne($ref_0, "value");
        return $ref_0.value || ($ref_1 = this.getNextProp(0), trackGetOne($ref_1, "value"), $ref_1.value) || ($ref_2 = this.getNextProp(1), trackGetOne($ref_2, "value"), $ref_2.value);
    }
    deepRef() {
        let $ref_0, $ref_1;
        $ref_0 = this.getProp();
        $ref_1 = this.getNextProp($ref_0.value);
        trackGetOne($ref_0, "value");
        trackGetOne($ref_1, "value");
        return $ref_1.value;
    }
    parameterRef(value = ($ref_0 = this.getProp()).value) {
        trackGetOne($ref_0, "value");
        return value;
    }
    indexRef() {
        let $ref_1;
        let a = [this.prop];
        let i = 0;
        $ref_1 = i++;
        trackGetOne(this, "prop");
        trackGetOne(a, $ref_1);
        trackGetOne(a[$ref_1], "value");
        return a[$ref_1].value;
    }
    doubleIndexRef() {
        let $ref_1, $ref_2;
        let a = [[this.prop]];
        let i = 0;
        let j = 0;
        $ref_1 = i++;
        $ref_2 = j++;
        trackGetOne(this, "prop");
        trackGetOne(a, $ref_1);
        trackGetOne(a[$ref_1], $ref_2);
        trackGetOne(a[$ref_1][$ref_2], "value");
        return a[$ref_1][$ref_2].value;
    }
    forVariableInitializerRef() {
        let $ref_1 = this.getProp(), i = $ref_1.value;
        for (; i < 1; i++) {
            break;
        }
        trackGetOne($ref_1, "value");
        return 0;
    }
    forDoubleVariableInitializerRef() {
        let i = this.prop.value, $ref_1 = this.getNextProp(i), j = $ref_1.value;
        for (trackGetOne($ref_1, "value"); j < 1; j++) {
            break;
        }
        trackGetOne(this, "prop");
        trackGetOne(this.prop, "value");
        return 0;
    }
    forExpressionInitializerRef() {
        let $ref_1;
        let i;
        $ref_1 = this.getProp();
        i = $ref_1.value;
        for (; i < 1; i++) {
            break;
        }
        trackGetOne($ref_1, "value");
        return 0;
    }
    forConditionRef() {
        let $ref_1;
        for (let i = 0; ($ref_1 = this.getProp(), i < $ref_1.value); i++) {
            break;
        }
        trackGetOne($ref_1, "value");
        return 0;
    }
    forDoubleConditionRef() {
        let $ref_1;
        for (let i = 0; ($ref_1 = this.getNextProp(i), trackGetOne($ref_1, "value"), i < $ref_1.value); i++) {
            break;
        }
        return 0;
    }
    forIncreasementRef() {
        let $ref_1;
        for (let i = 0; i < 1; ($ref_1 = this.getProp(), i += $ref_1.value, trackGetOne($ref_1, "value"))) {
            break;
        }
        return 0;
    }
    forDoubleIncreasementRef() {
        let $ref_1;
        for (let i = 0; i < 1; ($ref_1 = this.getNextProp(i), i += $ref_1.value, trackGetOne($ref_1, "value"))) {
            break;
        }
        return 0;
    }
    caseDefaultRef() {
        let $ref_1, $ref_2;
        var a = '';
        switch (a) {
            case '1':
                $ref_1 = this.getProp();
                $ref_1.value;
                trackGetOne($ref_1, "value");
                break;
            default:
                $ref_2 = this.getProp();
                $ref_2.value;
                trackGetOne($ref_2, "value");
        }
        return 0;
    }
}
