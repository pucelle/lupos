import { Component } from 'lupos.html';
import { trackGetOne, trackGet, trackSetOne } from "lupos";
export class TestMutable extends Component {
    static HydrationHash = "0S4Y";
    prop = [{ value: 1 }, { value: 2 }];
    dynamicVariableAsIndex() {
        let $ref_0;
        let index = 0;
        $ref_0 = index;
        this.prop[$ref_0].value;
        index++;
        this.prop[index].value;
        trackGetOne(this, "prop");
        trackGet(this.prop, $ref_0, index);
        trackGetOne(this.prop[$ref_0], "value");
        trackGetOne(this.prop[index], "value");
        return 0;
    }
    dynamicIndexChangeOtherWhere() {
        let $ref_0;
        let index = { value: 0 };
        $ref_0 = index.value;
        this.prop[$ref_0].value;
        index.value++;
        this.prop[index.value].value;
        trackGetOne(this, "prop");
        trackGet(this.prop, $ref_0, index.value);
        trackGetOne(this.prop[$ref_0], "value");
        trackGetOne(this.prop[index.value], "value");
        return 0;
    }
    dynamicExp() {
        let $ref_0;
        let a = this.prop[0];
        $ref_0 = a;
        $ref_0.value = 1;
        a = this.prop[1];
        a.value = 2;
        trackSetOne($ref_0, "value");
        trackSetOne(a, "value");
    }
    dynamicExpAndIndexParam() {
        let $ref_0;
        let index = 0;
        let a = this.getItem(index++);
        $ref_0 = a;
        $ref_0.value = 1;
        a = this.getItem(index++);
        a.value = 2;
        trackSetOne($ref_0, "value");
        trackSetOne(a, "value");
    }
    getItem(index) {
        trackGetOne(this, "prop");
        trackGetOne(this.prop, index);
        return this.prop[index];
    }
}
