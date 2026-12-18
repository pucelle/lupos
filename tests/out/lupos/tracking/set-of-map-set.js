import { Component } from 'lupos.html';
import { trackSetOne } from "lupos";
export class TestMap extends Component {
    static HydrationHash = "F5Lo";
    map = new Map();
    set() {
        this.map.set(0, 1);
        trackSetOne(this.map, "");
    }
}
export class TestSet extends Component {
    static HydrationHash = "7wmD";
    set = new Set();
    add() {
        this.set.add(0);
        trackSetOne(this.set, "");
    }
}
/** Optional collection writes must not evaluate arguments for absent receivers. */
export class TestOptionalCollectionWrite {
    /** Skip both computed arguments when the Map is absent. */
    set(map, key, value) {
        map && trackSetOne(map, "");
        return map?.set(key(), value());
    }
    /** Preserve the mutation result and guard its tracking. */
    delete(map) {
        map && trackSetOne(map, "");
        return map?.delete(0);
    }
    /** Support nullable Set receivers without evaluating the value twice. */
    add(set, value) {
        set && trackSetOne(set, "");
        return set?.add(value());
    }
}
