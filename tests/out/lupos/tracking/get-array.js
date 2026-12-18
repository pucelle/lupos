import { Component } from 'lupos.html';
import { trackGetOne, trackGet, trackSetOne } from "lupos";
export class TestArrayIndex extends Component {
    static HydrationHash = "xR9M";
    prop = [{ value: 1 }];
    fixedIndex() {
        trackGetOne(this, "prop");
        trackGetOne(this.prop, 0);
        trackGetOne(this.prop[0], "value");
        return this.prop[0].value;
    }
    dynamicIndex() {
        let i = 0;
        trackGetOne(this, "prop");
        trackGetOne(this.prop, i);
        trackGetOne(this.prop[i], "value");
        return this.prop[i].value;
    }
    getLast() {
        trackGetOne(this, "prop");
        trackGetOne(this.prop, "");
        if (this.prop.length > 0) {
            let $ref_0 = this.prop.length - 1;
            trackGetOne(this.prop, $ref_0);
            trackGetOne(this.prop[$ref_0], "value");
            return this.prop[$ref_0].value;
        }
        return undefined;
    }
}
export class TestArrayTuple extends Component {
    static HydrationHash = "iM1g";
    prop = [1, 1];
    fixedIndex() {
        trackGetOne(this, "prop");
        trackGet(this.prop, 0, 1);
        return this.prop[0] + this.prop[1];
    }
}
export class TestArrayMethods extends Component {
    static HydrationHash = "BEkn";
    prop = [1];
    push() {
        this.prop.push(1);
        trackSetOne(this.prop, "");
    }
    filter(fn) {
        trackGetOne(this, "prop");
        trackGetOne(this.prop, "");
        return this.prop.filter(fn);
    }
    refedFilter(fn) {
        let $ref_0;
        let prop = this.prop;
        $ref_0 = prop;
        prop = $ref_0.filter(fn);
        trackGetOne(this, "prop");
        trackGetOne($ref_0, "");
        return prop;
    }
}
export class TestAliasArrayTypeOfProp extends Component {
    static HydrationHash = "1f5L";
    prop = [{ value: 1 }];
    arrayAliasType() {
        trackGetOne(this, "prop");
        trackGetOne(this.prop, 0);
        trackGetOne(this.prop[0], "value");
        return this.prop[0].value;
    }
}
export class TestArrayBroadcastingObservedToMapFn extends Component {
    static HydrationHash = "tODu";
    prop = [{ value: 1 }];
    mapArrowFnNoBlocking() {
        trackGetOne(this, "prop");
        trackGetOne(this.prop, "");
        return this.prop.map(v => {
            trackGetOne(v, "value");
            return v.value;
        }).join('');
    }
    mapArrowFn() {
        trackGetOne(this, "prop");
        trackGetOne(this.prop, "");
        return this.prop.map(v => { trackGetOne(v, "value"); return v.value; }).join('');
    }
    mapFn() {
        trackGetOne(this, "prop");
        trackGetOne(this.prop, "");
        return this.prop.map(function (v) { trackGetOne(v, "value"); return v.value; }).join('');
    }
}
export class TestArrayElementsSpread {
    prop = [1];
    getProp() {
        trackGetOne(this.prop, "");
        return [...this.prop];
    }
    getSpreadProp() {
        let $ref_0;
        $ref_0 = this.getProp();
        trackGetOne($ref_0, "");
        return [...$ref_0];
    }
}
/** Optional Array reads retain guarded arguments and indexed access. */
export class TestOptionalArrayRead {
    /** Track collection reads through an optional native method. */
    includes(list) {
        trackGetOne(list, "");
        return list?.includes(1);
    }
    /** Skip an observed argument read when the list is absent. */
    includesArgument(list, data) {
        trackGetOne(list, "");
        return list?.includes((trackGetOne(data, "value"), data.value));
    }
    /** Nested reference assignments must not escape an optional initializer argument. */
    includesIndexedArgument(list, data, index) {
        let $ref_0;
        let found = list?.includes(($ref_0 = index(), trackGetOne(data, "values"), trackGetOne(data.values, $ref_0), data.values[$ref_0]));
        trackGetOne(list, "");
        return found;
    }
    /** Evaluate a computed index once and only for a present list. */
    element(list, index) {
        let $ref_0;
        return list?.[($ref_0 = index(), trackGetOne(list, $ref_0), $ref_0)];
    }
    /** Initializer references must remain inside the optional index guard. */
    elementVariable(list, index) {
        let $ref_0;
        let value = list?.[($ref_0 = index(), trackGetOne(list, $ref_0), $ref_0)];
        return value;
    }
    /** An inherited optional guard also skips the computed index. */
    elementNested(holder, index) {
        let $ref_0;
        trackGetOne(holder, "list");
        return holder?.list[($ref_0 = index(), trackGetOne(holder.list, $ref_0), $ref_0)];
    }
    /** The list guard must not remove an independent optional receiver's guard. */
    elementOtherOptionalReceiver(list, other) {
        let $ref_0;
        return list?.[($ref_0 = other?.index ?? 0, trackGetOne(list, $ref_0), trackGetOne(other, "index"), $ref_0)];
    }
    /** Guard optional length tracking on nullable receivers. */
    length(list) {
        trackGetOne(list, "");
        return list?.length;
    }
    /** Keep a continued property access inside the optional tracking guard. */
    lengthNested(holder) {
        trackGetOne(holder, "store");
        trackGetOne(holder?.store, "currentData");
        trackGetOne(holder?.store.currentData, "");
        return holder?.store.currentData?.length ?? 0;
    }
    /** Keep continued numeric element accesses inside the optional tracking guard. */
    lengthNestedElement(holder) {
        trackGetOne(holder, "stores");
        trackGetOne(holder?.stores[0], "currentData");
        trackGetOne(holder?.stores[0].currentData, "");
        return holder?.stores[(trackGetOne(holder.stores, 0), 0)].currentData?.length ?? 0;
    }
    /** Literal-key normalization must preserve inherited optional-chain state. */
    lengthNestedLiteral(holder) {
        trackGetOne(holder?.store.currentData, "");
        return holder?.[(trackGetOne(holder, "store"), "store")][(trackGetOne(holder.store, "currentData"), "currentData")]?.length ?? 0;
    }
    /** Tracking must not shift the positions of later call arguments. */
    callArguments(fn, data) {
        return fn?.((trackGetOne(data, "key"), data.key), (trackGetOne(data, "value"), data.value));
    }
    /** Keep spread dependencies guarded without altering the argument list. */
    callSpread(fn, values) {
        return fn?.(...(trackGetOne(values, ""), values));
    }
}
