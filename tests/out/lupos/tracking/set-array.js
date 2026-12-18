import { Component } from 'lupos.html';
import { trackSetOne } from "lupos";
export class TestArrayProp extends Component {
    static HydrationHash = "S64H";
    prop = [{ value: 1 }];
    fixedIndex() {
        this.prop[0].value += 1;
        trackSetOne(this.prop[0], "value");
    }
    dynamicIndex() {
        let i = 0;
        this.prop[i].value += 1;
        trackSetOne(this.prop[i], "value");
    }
}
export class TestAliasArrayTypeOfProp extends Component {
    static HydrationHash = "-9aG";
    prop = [{ value: 1 }];
    arrayAliasType() {
        this.prop[0].value += 1;
        trackSetOne(this.prop[0], "value");
    }
}
export class TestArrayBroadcastingObservedToEachFn extends Component {
    static HydrationHash = "H3tu";
    prop = [{ value: 1 }];
    eachArrowFnNoBlocking() {
        this.prop.forEach(v => {
            let $result_1 = v.value += 1;
            trackSetOne(v, "value");
            return $result_1;
        });
    }
    eachArrowFn() {
        this.prop.forEach(v => { v.value += 1; trackSetOne(v, "value"); });
    }
    eachFn() {
        this.prop.forEach(function (v) { v.value += 1; trackSetOne(v, "value"); });
    }
}
export class TestArrayElementsSet extends Component {
    static HydrationHash = "CDL9";
    list = [];
    setAtIndex() {
        this.list[0] = 1;
        trackSetOne(this.list, 0);
    }
    toggleElementSet(item) {
        if (this.list.includes(item)) {
            this.list.splice(this.list.indexOf(item), 1);
        }
        else {
            this.list.push(item);
        }
        trackSetOne(this.list, "");
    }
    elementAssignment(item) {
        if (this.list.includes(item)) {
            this.list.splice(this.list.indexOf(item), 1);
            trackSetOne(this.list, "");
        }
        else {
            this.list = [item];
            trackSetOne(this, "list");
        }
    }
}
/** Optional Array mutations must retain their results and evaluation order. */
export class TestOptionalArrayWrite {
    /** Track a push only when the receiver is present. */
    push(list) {
        list && trackSetOne(list, "");
        return list?.push(1);
    }
    /** Skip a computed argument when the list is absent. */
    pushArgument(list, value) {
        list && trackSetOne(list, "");
        return list?.push(value());
    }
    /** Evaluate a computed receiver once and keep its argument guarded. */
    pushReceiver(read, value) {
        let $ref_0;
        $ref_0 = read();
        $ref_0 && trackSetOne($ref_0, "");
        return $ref_0?.push(value());
    }
    /** Guard a zero-argument mutation for nullable receivers. */
    pop(list) {
        list && trackSetOne(list, "");
        return list?.pop();
    }
    /** Removing the first element is also a collection mutation. */
    shift(list) {
        list && trackSetOne(list, "");
        return list?.shift();
    }
    /** Reordering mutates the original collection while returning it. */
    reverse(list) {
        list && trackSetOne(list, "");
        return list?.reverse();
    }
    /** Replacing element values is a mutation, not a collection read. */
    fill(list) {
        list && trackSetOne(list, "");
        return list?.fill(3);
    }
    /** Copying within the same collection must emit set tracking. */
    copyWithin(list) {
        list && trackSetOne(list, "");
        return list?.copyWithin(0, 1);
    }
}
