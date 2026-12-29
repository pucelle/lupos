import { trackGetOne, trackSetOne, trackGet } from "lupos";
/** Represents a retained node that handles its own invalidation. */
class NodeBase {
    /** The value read without an automatic subscription. */
    value = 1;
}
/** Represents an item that inherits its observation policy. */
class Item extends NodeBase {
}
/** Represents an observed item in an unobserved array. */
class Model {
    /** The value that triggers updates to readers of the model. */
    value = 2;
}
/** Represents collections whose membership and item fields have independent subscriptions. */
export class Collections {
    /** The array that inherits observation from this owner. */
    items = [new Item()];
    /** The equivalent generic array declaration. */
    generic = [new Item()];
    /** The array that can be replaced with `null`. */
    optional = [new Item()];
    /** The outer array containing the same observed list. */
    nested = [this.items];
    /** The explicitly observed array of unobserved items. */
    visible = [new Item()];
    /** The unobserved array of observed models. */
    hidden = [new Model()];
    /** The array whose item annotation is erased by TypeScript. */
    plain = [{ value: 3 }];
    /** Returns values from indexed reads, destructuring, callbacks, loops and shallow copies. */
    read() {
        let [first] = this.items;
        let values = [this.items[0].value, first.value];
        for (let item of this.items) {
            values.push(item.value);
        }
        trackGet(this, "items", "generic", "optional", "nested", "visible", "hidden", "plain");
        trackGetOne(this.items, "");
        trackGetOne(this.generic, "");
        trackGetOne(this.optional, "");
        trackGetOne(this.nested, 0);
        trackGetOne(this.nested[0], "");
        trackGetOne(this.visible, "");
        trackGetOne(this.plain, "");
        return [
            values,
            this.items.slice().map(item => item.value),
            this.generic.map(item => item.value),
            this.optional?.map(item => item.value),
            this.nested[0].map(item => item.value),
            this.visible.map(item => item.value),
            this.hidden.map(item => {
                trackGetOne(item, "value");
                return item.value;
            }),
            this.plain.map(item => item.value),
        ];
    }
    /** Appends items to both observed and unobserved arrays. */
    append() {
        this.items.push(new Item());
        this.generic.push(new Item());
        this.optional?.push(new Item());
        this.visible.push(new Item());
        this.hidden.push(new Model());
        trackSetOne(this.items, "");
        trackSetOne(this.generic, "");
        this.optional && trackSetOne(this.optional, "");
        trackSetOne(this.visible, "");
    }
}
/** Represents collections with distinct membership, key and value subscriptions. */
export class KeyedCollections {
    /** The unobserved key shared by the map and set. */
    key = new Item();
    /** The independently observed value. */
    model = new Model();
    /** The map with inherited key and value policies. */
    map = new Map([[this.key, this.model]]);
    /** The set whose items inherit an opt-out. */
    set = new Set([this.key]);
    /** The map whose explicit markers override the enclosing owner. */
    inverse = new Map([[this.model, this.key]]);
    /** The unobserved container holding an observed model. */
    hidden = this.map;
    /** The field annotations reverse the class defaults for both positions. */
    overrides = new Map([[this.model, this.key]]);
    /** The optional map with an explicit value opt-out. */
    optional = new Map([[0, this.key]]);
    /** The constructor supplies the item's observation policy. */
    plain = new Set([this.key]);
    /** Returns fields from both sides of each entry. */
    entries() {
        let total = 0;
        for (let [key, value] of this.map) {
            total += key.value + value.value;
            trackGetOne(value, "value");
        }
        trackGetOne(this, "map");
        trackGetOne(this.map, "");
        return total;
    }
    /** Returns the total using explicit entry positions and separate iterators. */
    positions() {
        let total = 0;
        for (let [key, value] of this.inverse.entries()) {
            total += key.value + value.value;
            trackGetOne(key, "value");
        }
        for (let pair of this.inverse) {
            total += pair[0].value + pair[1].value;
            trackGet(pair, 0, 1);
            trackGetOne(pair[0], "value");
        }
        for (let key of this.inverse.keys()) {
            total += key.value;
            trackGetOne(key, "value");
        }
        for (let value of this.inverse.values()) {
            total += value.value;
        }
        trackGetOne(this, "inverse");
        trackGetOne(this.inverse, "");
        return total;
    }
    /** Returns the total from iterators whose annotations override the inferred classes. */
    overriddenFields() {
        let total = 0;
        for (let key of this.overrides.keys()) {
            total += key.value;
        }
        for (let value of this.overrides.values()) {
            total += value.value;
            trackGetOne(value, "value");
        }
        trackGetOne(this, "overrides");
        trackGetOne(this.overrides, "");
        return total;
    }
    /** Returns the value from a map that opts out of membership tracking. */
    lookup() {
        let $ref_0;
        $ref_0 = this.hidden.get(this.key);
        trackGet(this, "hidden", "key");
        trackGetOne($ref_0, "value");
        return $ref_0?.value;
    }
    /** Returns a field through a nullable receiver and an optional result. */
    optionalLookup() {
        trackGetOne(this, "optional");
        trackGetOne(this.optional, "");
        return this.optional?.get(0)?.value;
    }
    /** Returns the sum from a synchronous callback with a block body. */
    mapCallback() {
        let total = 0;
        this.map.forEach((value, key) => {
            total += value.value + key.value;
            trackGetOne(value, "value");
        });
        trackGetOne(this, "map");
        trackGetOne(this.map, "");
        return total;
    }
    /** Returns the sum using the two equivalent set callback arguments. */
    setCallback() {
        let total = 0;
        this.set.forEach((value, key) => total += value.value + key.value);
        trackGetOne(this, "set");
        trackGetOne(this.set, "");
        return total;
    }
    /** Returns both copies of the same value from each set entry. */
    setEntries() {
        let total = 0;
        for (let [key, value] of this.plain.entries()) {
            total += key.value + value.value;
        }
        trackGetOne(this, "plain");
        trackGetOne(this.plain, "");
        return total;
    }
    /** Updates each field according to its own observation policy. */
    change() {
        this.inverse.forEach((value, key) => {
            value.value++;
            key.value++;
            trackSetOne(key, "value");
        });
        this.set.forEach(value => value.value++);
        this.inverse.get(this.model).value++;
    }
    /** Adds entries to collections that may have been empty during a read. */
    insert() {
        this.map.set(this.key, this.model);
        this.set.add(this.key);
        this.plain.add(this.key);
        trackSetOne(this.map, "");
        trackSetOne(this.set, "");
        trackSetOne(this.plain, "");
    }
}
/** Execution-sensitive tracking cases exercised by the runtime compiler tests. */
export class Execution {
    /** Short-circuit operands. */
    flag = false;
    a = 1;
    b = 2;
    /** Repeated input, empty until supplied by the caller. */
    list = [];
    /** A nested read would throw when no branch was taken. */
    item = null;
    /** Receiver for computed writes. */
    values = {};
    /** Count evaluation without changing the receiver field. */
    count = 0;
    /** Returns whether the method overrides the base implementation without tracking the prototype. */
    get overridesAnd() {
        return this.and !== Execution.prototype.and;
    }
    /** Returns the base class prototype through a literal property access. */
    get basePrototype() {
        return Execution['prototype'];
    }
    /** Reads a mutable property named `prototype` on an ordinary object. */
    readPrototype(data) {
        trackGetOne(data, "prototype");
        return data.prototype;
    }
    /** A getter must run once per authored use. */
    get current() {
        this.count++;
        trackSetOne(this, "count");
        return this.item;
    }
    /** Test the skipped right side of a conjunction. */
    and() {
        trackGetOne(this, "flag");
        return this.flag && (trackGetOne(this, "a"), this.a) ? (trackGetOne(this, "b"), this.b) : (trackGetOne(this, "a"), this.a);
    }
    /** Test the skipped right side of a disjunction. */
    or() {
        trackGetOne(this, "flag");
        return this.flag || (trackGetOne(this, "a"), this.a) ? (trackGetOne(this, "a"), this.a) : (trackGetOne(this, "b"), this.b);
    }
    /** Test a negated nested condition. */
    negated() {
        trackGetOne(this, "flag");
        return !(this.flag && (trackGetOne(this, "a"), this.a)) ? (trackGetOne(this, "a"), this.a) : (trackGetOne(this, "b"), this.b);
    }
    /** Preserve optional chaining through a nested receiver. */
    optional() {
        trackGetOne(this, "item");
        trackGetOne(this.item, "sub");
        trackGetOne(this.item?.sub, "x");
        return this.item?.sub.x;
    }
    /** Preserve nullable getter evaluation. */
    getOptional() {
        let $ref_0;
        return ($ref_0 = this.current, trackGetOne($ref_0, "sub"), trackGetOne($ref_0?.sub, "x"), $ref_0)?.sub.x;
    }
    /** Earlier operands can change the getter result. */
    ordered(before) {
        let $ref_0;
        return before() + ($ref_0 = this.current, trackGetOne($ref_0, "sub"), trackGetOne($ref_0.sub, "x"), $ref_0).sub.x;
    }
    /** A getter guarding a computed index must run before its argument. */
    getKey(key) {
        let $ref_0, $ref_1;
        return ($ref_0 = this.current, $ref_0)?.[($ref_1 = key(), trackGetOne($ref_0?.[$ref_1], "x"), trackGetOne($ref_0, $ref_1), $ref_1)]?.x;
    }
    /** A repeated getter must never be lifted outside its callback. */
    getRepeated() {
        let $ref_0;
        trackGetOne(this, "list");
        trackGetOne(this.list, "");
        return this.list.map(n => n + ($ref_0 = this.current, trackGetOne($ref_0, "sub"), trackGetOne($ref_0.sub, "x"), $ref_0).sub.x);
    }
    /** An optional index should stay lazy. */
    optionalKey(key) {
        let $ref_0;
        trackGetOne(this, "item");
        return this.item?.[($ref_0 = key(), trackGetOne(this.item?.[$ref_0], "x"), trackGetOne(this.item, $ref_0), $ref_0)]?.x;
    }
    /** Read the nested receiver once the callback actually runs. */
    map() {
        let $tracked_0 = false;
        let $receiver_0;
        let $previous_0;
        let $previous_1;
        trackGetOne(this, "list");
        trackGetOne(this.list, "");
        return this.list.map(n => {
            $tracked_0 || (trackGetOne(this, "item"), $tracked_0 = true);
            $previous_0 !== ($receiver_0 = this.item) && trackGetOne($previous_0 = $receiver_0, "sub");
            $previous_1 !== ($receiver_0 = this.item.sub) && trackGetOne($previous_1 = $receiver_0, "x");
            return n + this.item.sub.x;
        });
    }
    /** Zero iterations must not evaluate a nested receiver. */
    loop() {
        let sum = 0;
        let $tracked_0 = false;
        let $receiver_0;
        let $previous_0;
        let $previous_1;
        for (let n of this.list) {
            sum += n + this.item.sub.x;
            $tracked_0 || (trackGetOne(this, "item"), $tracked_0 = true);
            $previous_0 !== ($receiver_0 = this.item) && trackGetOne($previous_0 = $receiver_0, "sub");
            $previous_1 !== ($receiver_0 = this.item.sub) && trackGetOne($previous_1 = $receiver_0, "x");
        }
        trackGetOne(this, "list");
        trackGetOne(this.list, "");
        return sum;
    }
    /** The unmatched path evaluates neither body. */
    select(key) {
        switch (key) {
            case 1:
                trackGetOne(this, "item");
                trackGetOne(this.item, "sub");
                trackGetOne(this.item.sub, "x");
                return this.item.sub.x;
            case 2:
                trackGetOne(this, "item");
                trackGetOne(this.item, "sub");
                trackGetOne(this.item.sub, "x");
                return this.item.sub.x + 1;
        }
        return 0;
    }
    /** A successful first case skips later labels. */
    label(key) {
        switch (key) {
            case 1: return 1;
            case (trackGetOne(this, "item"), trackGetOne(this.item, "sub"), trackGetOne(this.item.sub, "x"), this.item.sub.x): return 2;
            default: return 0;
        }
    }
    /** No write for unmatched keys. */
    switchWrite(key) {
        switch (key) {
            case 1:
                this.a++;
                trackSetOne(this, "a");
                break;
            case 2:
                this.a++;
                trackSetOne(this, "a");
                break;
        }
    }
    /** Skip iterations without a write. */
    add() {
        let $written_0 = false;
        for (let n of this.list) {
            if (n > 0) {
                this.a += n;
                $written_0 = true;
            }
        }
        if ($written_0) {
            trackSetOne(this, "a");
        }
    }
    /** Never notify for callback slots skipped by forEach. */
    each() {
        let $written_0 = false;
        this.list.forEach(n => {
            let $result_1 = this.a = n;
            $written_0 = true;
            return $result_1;
        });
        if ($written_0) {
            trackSetOne(this, "a");
        }
    }
    /** A break skips later writes and reaches the single trailing notification. */
    stop() {
        let $written_0 = false;
        for (let n of this.list) {
            if (!n) {
                break;
            }
            this.a = n;
            $written_0 = true;
        }
        if ($written_0) {
            trackSetOne(this, "a");
        }
    }
    /** Preserve the assigned result and notify the exact index after the write. */
    mapWrites() {
        return this.list.map((n, index) => {
            let $result_2 = this.values[index] = n;
            trackSetOne(this.values, index);
            return $result_2;
        });
    }
    /** Keep per-element receivers and dynamic keys local. */
    indexed(keys) {
        for (let key of keys) {
            this.values[key] = 1;
            trackSetOne(this.values, key);
        }
    }
    /** Notify only the executed path when the loop exits early. */
    exit() {
        for (let n of this.list) {
            if (n < 0) {
                continue;
            }
            if (!n) {
                return;
            }
            this.a = n;
            trackSetOne(this, "a");
        }
    }
    /** Conditional writes in expression context must return the selected value. */
    assign(key, value) {
        let $ref_0, $ref_1, $ref_2;
        return ($ref_0 = this.values)[$ref_1 = key()] ?? ($ref_2 = $ref_0[$ref_1] = value(), trackSetOne($ref_0, $ref_1), $ref_2);
    }
    /** Short-circuit assignments must not lose the result. */
    andAssign() {
        let $ref_0;
        return this.a && ($ref_0 = this.a = 3, trackSetOne(this, "a"), $ref_0);
    }
    /** Assign only for falsy values. */
    orAssign() {
        let $ref_0;
        return this.a || ($ref_0 = this.a = 3, trackSetOne(this, "a"), $ref_0);
    }
    /** An ordinary assignment is still a notification even for an equal value. */
    same() {
        this.a = this.a;
        trackSetOne(this, "a");
    }
    /** Select a different nested receiver on each iteration. */
    choose(item) {
        this.item = item;
        trackSetOne(this, "item");
    }
    /** Both forms must subscribe to each selected receiver. */
    changing(rows, mapped) {
        if (mapped) {
            let $tracked_0 = false;
            let $receiver_0;
            let $previous_0;
            let $previous_1;
            return rows.map(row => {
                this.choose(row);
                $tracked_0 || (trackGetOne(this, "item"), $tracked_0 = true);
                $previous_0 !== ($receiver_0 = this.item) && trackGetOne($previous_0 = $receiver_0, "sub");
                $previous_1 !== ($receiver_0 = this.item.sub) && trackGetOne($previous_1 = $receiver_0, "x");
                return this.item.sub.x;
            });
        }
        let values = [];
        let $tracked_0 = false;
        let $receiver_0;
        let $previous_0;
        let $previous_1;
        for (let row of rows) {
            this.choose(row);
            values.push(this.item.sub.x);
            $tracked_0 || (trackGetOne(this, "item"), $tracked_0 = true);
            $previous_0 !== ($receiver_0 = this.item) && trackGetOne($previous_0 = $receiver_0, "sub");
            $previous_1 !== ($receiver_0 = this.item.sub) && trackGetOne($previous_1 = $receiver_0, "x");
        }
        return values;
    }
    /** Both labeled jumps skip the inner loop's trailing notification. */
    jump(again) {
        outer: for (let n of this.list) {
            for (let value of [n]) {
                this.a = value;
                trackSetOne(this, "a");
                if (again) {
                    continue outer;
                }
                break outer;
            }
        }
    }
}
