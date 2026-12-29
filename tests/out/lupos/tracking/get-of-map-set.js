import { Component } from 'lupos.html';
import { trackGetOne, trackSetOne } from "lupos";
export class TestMap extends Component {
    static HydrationHash = "z_Li";
    map = new Map();
    has() {
        trackGetOne(this, "map");
        trackGetOne(this.map, "");
        return this.map.has(0);
    }
    get() {
        trackGetOne(this, "map");
        trackGetOne(this.map, "");
        return this.map.get(0);
    }
    size() {
        trackGetOne(this, "map");
        trackGetOne(this.map, "");
        return this.map.size;
    }
    clear() {
        this.map.clear();
        trackSetOne(this.map, "");
    }
}
export class TestObservingOfMapMember extends Component {
    static HydrationHash = "f3nW";
    map = new Map();
    list = [];
    getValue() {
        let $ref_0;
        $ref_0 = this.map.get(0);
        trackGetOne(this, "map");
        trackGetOne(this.map, "");
        trackGetOne($ref_0, "value");
        return $ref_0.value;
    }
    getValueQuery() {
        let $ref_0;
        $ref_0 = this.map.get(0);
        trackGetOne(this, "map");
        trackGetOne(this.map, "");
        trackGetOne($ref_0, "value");
        return $ref_0?.value;
    }
    getValueByVariable() {
        let item = this.map.get(0);
        trackGetOne(this, "map");
        trackGetOne(this.map, "");
        trackGetOne(item, "value");
        return item.value;
    }
    findAtList() {
        let item = this.list.find(v => {
            trackGetOne(v, "value");
            return v.value === 0;
        });
        trackGetOne(this, "list");
        trackGetOne(this.list, "");
        trackGetOne(item, "value");
        return item.value;
    }
    forOfKeys() {
        let sum = 0;
        for (let value of this.map.keys()) {
            sum += value;
        }
        trackGetOne(this, "map");
        trackGetOne(this.map, "");
        return sum;
    }
    forOfValues() {
        let sum = 0;
        for (let value of this.map.values()) {
            sum += value.value;
            trackGetOne(value, "value");
        }
        trackGetOne(this, "map");
        trackGetOne(this.map, "");
        return sum;
    }
    forOfKeyValues() {
        let sum = 0;
        for (let [key, value] of this.map) {
            sum += key + value.value;
            trackGetOne(value, "value");
        }
        trackGetOne(this, "map");
        trackGetOne(this.map, "");
        return sum;
    }
    filterList() {
        let items = this.list.filter(v => {
            trackGetOne(v, "value");
            return v.value === 0;
        });
        items.push({ value: 1, visible: true });
        trackGetOne(this, "list");
        trackGetOne(this.list, "");
        return items.map(v => {
            trackGetOne(v, "value");
            return v.value;
        });
    }
    filterListWithDifferentRead() {
        let items = this.list.filter(v => {
            trackGetOne(v, "visible");
            return v.visible;
        });
        trackGetOne(this, "list");
        trackGetOne(this.list, "");
        return items.map(v => {
            trackGetOne(v, "value");
            return v.value;
        });
    }
    filterListIndex() {
        let item = this.list.filter(v => {
            trackGetOne(v, "visible");
            return v.visible;
        })[0];
        trackGetOne(this, "list");
        trackGetOne(this.list, "");
        trackGetOne(item, "value");
        return item.value;
    }
    filterListForOf() {
        let total = 0;
        for (let item of this.list.filter(v => {
            trackGetOne(v, "visible");
            return v.visible;
        })) {
            total += item.value;
            trackGetOne(item, "value");
        }
        trackGetOne(this, "list");
        trackGetOne(this.list, "");
        return total;
    }
    filterListDestructuring() {
        let [item] = this.list.filter(v => {
            trackGetOne(v, "visible");
            return v.visible;
        });
        trackGetOne(this, "list");
        trackGetOne(this.list, "");
        trackGetOne(item, "value");
        return item.value;
    }
    sortFilteredListWithoutAnyReference() {
        trackGetOne(this, "list");
        trackGetOne(this.list, "");
        return this.list
            .filter(v => {
            trackGetOne(v, "visible");
            return v.visible;
        })
            .sort((a, b) => {
            trackGetOne(a, "value");
            trackGetOne(b, "value");
            return a.value - b.value;
        })
            .map(v => {
            trackGetOne(v, "value");
            return v.value;
        });
    }
    copyingMethodsPreserveElements() {
        let item1 = this.list.slice().at(0);
        let item2 = this.list.toReversed().findLast(v => {
            trackGetOne(v, "visible");
            return v.visible;
        });
        let item3 = this.list.concat([])[0];
        trackGetOne(this, "list");
        trackGetOne(this.list, "");
        trackGetOne(item1, "value");
        trackGetOne(item2, "value");
        trackGetOne(item3, "value");
        return item1.value + item2.value + item3.value;
    }
    spreadAndConditionalCopies(useFilter) {
        let filtered = this.list.filter(v => {
            trackGetOne(v, "visible");
            return v.visible;
        });
        let items = useFilter ? [...filtered] : this.list.slice();
        trackGetOne(this, "list");
        trackGetOne(this.list, "");
        return items.map(v => {
            trackGetOne(v, "value");
            return v.value;
        });
    }
}
export class TestSet extends Component {
    static HydrationHash = "o2Lx";
    set = new Set();
    has() {
        trackGetOne(this, "set");
        trackGetOne(this.set, "");
        return this.set.has(0);
    }
    forOf() {
        let sum = 0;
        for (let value of this.set) {
            sum += value;
        }
        trackGetOne(this, "set");
        trackGetOne(this.set, "");
        return sum;
    }
    size() {
        trackGetOne(this, "set");
        trackGetOne(this.set, "");
        return this.set.size;
    }
    clear() {
        this.set.clear();
        trackSetOne(this.set, "");
    }
}
/** Optional collection reads must preserve their receiver and argument guards. */
export class TestOptionalCollectionRead {
    /** Track Map contents only when the receiver exists. */
    has(map) {
        trackGetOne(map, "");
        return map?.has(0);
    }
    /** Support null receivers as well as undefined receivers. */
    get(map) {
        trackGetOne(map, "");
        return map?.get(0);
    }
    /** Do not read or track an argument when the optional call is skipped. */
    hasArgument(map, data) {
        trackGetOne(map, "");
        return map?.has((trackGetOne(data, "key"), data.key));
    }
    /** Evaluate a computed receiver once, even when tracking its contents. */
    hasReceiver(read) {
        let $ref_0;
        $ref_0 = read();
        trackGetOne($ref_0, "");
        return $ref_0?.has(0);
    }
    /** Preserve a guard inherited from an earlier access in the chain. */
    hasNested(holder) {
        trackGetOne(holder, "map");
        trackGetOne(holder?.map, "");
        return holder?.map.has(0);
    }
    /** Track Set membership behind the optional receiver guard. */
    hasSet(set) {
        trackGetOne(set, "");
        return set?.has(0);
    }
}
