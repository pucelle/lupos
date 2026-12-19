import { trackGetOne, trackSetOne } from 'lupos';
/** Inherited markers still apply through generic receivers. */
class Base {
    /** Optional callback. */
    predicate;
}
/** Exercise property and value observation separately. */
export class Fields extends Base {
    data = { value: 0 };
    cache = new Set();
    normal = new Set();
    /** Read through aliases, destructuring and literal keys. */
    read(options) {
        let alias = this;
        let { predicate: callback } = alias;
        let { filter, active } = options;
        trackGetOne(options, "active");
        trackGetOne(this.data, "value");
        trackGetOne(this, "normal");
        return [
            this.predicate?.(1), alias['predicate']?.(1), callback?.(1),
            filter?.(1), options.filter?.(1), active,
            this.data.value, this.cache.size, this.normal.size,
        ];
    }
    /** Mutate fields and their values. */
    change(options) {
        this.predicate = value => value > 0;
        this['predicate'] = undefined;
        delete this.predicate;
        options.filter = undefined;
        this.data.value++;
        this.cache.add(1);
        this.normal.add(1);
        trackSetOne(this.data, "value");
    }
    /** Replace observed and unobserved values. */
    replace() {
        this.data = { value: 1 };
        this.cache = new Set();
        this.normal = new Set();
        trackSetOne(this, "normal");
    }
}
