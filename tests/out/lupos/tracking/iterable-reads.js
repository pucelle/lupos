import { trackGetOne, trackSetOne } from "lupos";
/** Explicit property markers take priority over the containing object. */
class State {
    /** Reactive members shared by the views. */
    selected = new Set();
    /** Internal bookkeeping. */
    pending = new Map();
}
/** Exercise getters, calls and nested destructuring in the emitted program. */
export class IterableReads {
    /** Stable target for checking receiver identity. */
    data = new State();
    /** Count evaluations outside the reactive dependency graph. */
    calls = [];
    /** Receiver that must be evaluated only once. */
    get state() {
        this.calls.push(1);
        return this.data;
    }
    /** Include a loop that never enters its body. */
    count() {
        let $ref_0;
        let count = 0;
        for (let _item of ($ref_0 = this.state.selected, trackGetOne($ref_0, ""), $ref_0)) {
            count++;
        }
        return count;
    }
    /** Suspend after the collection has already been tracked. */
    *values() {
        let $ref_0;
        for (let value of ($ref_0 = this.state.selected, trackGetOne($ref_0, ""), $ref_0)) {
            yield value;
        }
    }
    /** Track a call result before the first suspension. */
    async first(read) {
        let $ref_0;
        for await (let value of ($ref_0 = read(), trackGetOne($ref_0, ""), $ref_0)) {
            return value;
        }
        return undefined;
    }
    /** Only evaluate the chosen iterator source. */
    *conditional(useGetter) {
        let $ref_0;
        for (let item of ($ref_0 = useGetter ? this.state.selected : this.data.selected, trackGetOne($ref_0, ""), $ref_0)) {
            yield item;
        }
    }
    /** Check other wildcard reads. */
    copy() {
        let $ref_0;
        $ref_0 = this.state.selected;
        trackGetOne($ref_0, "");
        return [...$ref_0];
    }
    /** Only the selected set should notify. */
    change() {
        let { pending, selected } = this.state;
        pending.set(1, true);
        selected.add(1);
        trackSetOne(selected, "");
    }
    /** Preserve nested property names through aliases. */
    clear() {
        let { state: { ['pending']: queue, selected: items } } = this;
        queue.clear();
        items.clear();
        trackSetOne(items, "");
    }
    /** Explicit observed members also override an unobserved container. */
    read(source) {
        let { pending, selected } = source;
        trackGetOne(selected, "");
        return pending.size + selected.size;
    }
}
