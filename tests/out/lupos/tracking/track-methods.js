import { getIncrementalId, Effector, trackGetOne, trackSetOne, trackSet, trackGet } from 'lupos';
/** Default queries, explicit changes and opt-outs. */
export class Position {
    x = 0;
    y = 0;
    /** Read the whole position. */
    sum() {
        return this.x + this.y;
    }
    /** Only read the horizontal coordinate. */
    horizontal() {
        return this.x;
    }
    /** Mutate one axis. */
    moveY() {
        this.y++;
    }
    /** Both keys are siblings. */
    move() {
        this.x++;
        this.y++;
    }
    /** No receiver dependency. */
    debug() {
        return this.y;
    }
    /** Callback parameters inherit observation from the collection. */
    each(fn) {
        return fn({ value: this.x });
    }
    /** Invoke a receiver write and an argument read. */
    copy(other) {
        this.x = other.x;
        this.y = other.y;
    }
}
/** Inherited writes take precedence over a default read. */
export class Child extends Position {
    moveY() {
        this.y += 2;
    }
}
/** Only observed receivers emit dependencies. */
export class View {
    position = new Child();
    other = new Position();
    raw = new Position();
    /** Track one key only. */
    horizontal() {
        trackGetOne(this, "position");
        trackGetOne(this.position, "x");
        return this.position.horizontal();
    }
    /** Use the default. */
    sum() {
        trackGetOne(this, "position");
        trackGetOne(this.position, "");
        return this.position.sum();
    }
    /** Invalidate one key. */
    moveY() {
        this.position.moveY();
        trackSetOne(this.position, "y");
    }
    /** Invalidate both keys. */
    move() {
        this.position.move();
        trackSet(this.position, "x", "y");
    }
    /** Take a reference without calling it. */
    extract() {
        trackGetOne(this, "position");
        return this.position.move;
    }
    /** No receiver dependency for ignored calls. */
    debug() {
        this.raw.move();
        trackGet(this, "raw", "position");
        return this.position.debug() + this.raw.sum();
    }
    /** Access an item supplied by an observed receiver. */
    item() {
        trackGetOne(this, "position");
        trackGetOne(this.position, "");
        return this.position.each(item => {
            trackGetOne(item, "value");
            return item.value;
        });
    }
    /** Normal mutations suppress incidental reads. */
    copy() {
        this.position.copy(this.other);
        trackSetOne(this.position, "");
    }
    /** Read an optional receiver. */
    optional(value) {
        trackGetOne(value, "x");
        return value?.horizontal();
    }
    /** Optional writes require a guard. */
    optionalWrite(value) {
        value?.move();
        value && trackSet(value, "x", "y");
    }
    /** Read through a typed interface. */
    read(value) {
        trackGetOne(value, "x");
        return value.value();
    }
    /** Write through a typed interface. */
    reset(value) {
        value.reset();
        trackSetOne(value, "x");
    }
}
/** Effects capture argument dependencies alongside receiver writes. */
export class Synchronizer {
    iid = getIncrementalId();
    source = new Position();
    destination = new Position();
    onCreated() {
        this.$synchronize_effector = new Effector(this.synchronize, this);
    }
    onConnected() {
        this.$synchronize_effector.connect();
    }
    onWillDisconnect() {
        this.$synchronize_effector.disconnect();
    }
    synchronize() {
        this.destination.copy(this.source);
        trackGetOne(this.source, "");
        trackSetOne(this.destination, "");
    }
}
