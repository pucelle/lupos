import { Component } from 'lupos.html';
import { trackGetOne, trackGet } from "lupos";
export class TestCommonSyntax extends Component {
    static HydrationHash = "bzq0";
    item = { value: 1, nested: { value: 2 } };
    items = [this.item];
    record = { item: this.item };
    testTryCatchFinally() {
        let value = 0;
        try {
            value = this.item.value;
        }
        catch (error) {
            value = error instanceof Error ? this.item.value : 0;
        }
        finally {
            this.item.nested?.value;
        }
        trackGetOne(this, "item");
        trackGet(this.item, "value", "nested");
        trackGetOne(this.item.nested, "value");
        return value;
    }
    testForIn() {
        let total = 0;
        for (let key in this.record) {
            total += this.record[key].value;
            trackGetOne(this.record, key);
            trackGetOne(this.record[key], "value");
        }
        trackGetOne(this, "record");
        return total;
    }
    async testForAwaitOf() {
        let total = 0;
        for await (let item of this.items) {
            total += item.value;
            trackGetOne(item, "value");
        }
        trackGetOne(this, "items");
        trackGetOne(this.items, "");
        return total;
    }
    testDestructuringAndSpread() {
        let { value, nested = { value: 0 } } = this.item;
        let [first = this.item, ...rest] = this.items;
        let clone = { ...first, value: first.value + nested.value };
        trackGet(this, "item", "items");
        trackGet(this.item, "value", "nested");
        trackGetOne(this.items, "");
        trackGetOne(first, "");
        trackGetOne(nested, "value");
        trackGetOne(rest, "");
        return [value, clone, ...rest];
    }
    /** Object rest reads every remaining property of the source object. */
    testObjectRest() {
        let { value, ...rest } = this.item;
        trackGetOne(this, "item");
        trackGetOne(this.item, "");
        return [value, rest];
    }
    /** Nested array rest tracks all elements at the nested receiver, not an index. */
    testNestedArrayRest() {
        let { items: [, ...rest] } = this;
        trackGetOne(this, "items");
        trackGetOne(this.items, "");
        return rest;
    }
    testOptionalAndComputedAccess(key) {
        trackGetOne(this, "item");
        return this.item?.[(trackGetOne(this.item, key), key)] ?? (trackGetOne(this.item, "nested"), trackGetOne(this.item.nested, "value"), this.item.nested?.value) ?? 0;
    }
    testFunctionForms() {
        let arrow = (value = this.item.value) => {
            trackGetOne(this.item, "value");
            return value + this.item.value;
        };
        let expression = function* (item) {
            trackGetOne(item, "value");
            yield item.value;
            trackGetOne(item, "nested");
            trackGetOne(item.nested, "value");
            yield* [item.nested?.value ?? 0];
        };
        trackGetOne(this, "item");
        return [arrow(), ...expression(this.item)];
    }
}
