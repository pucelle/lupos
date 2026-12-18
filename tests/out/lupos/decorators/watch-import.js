import { Component } from 'lupos.html';
import { trackGetOne, Watcher } from 'lupos';
/** Ensure string watchers import tracking without other observed reads in the file. */
export class TestWatchImport extends Component {
    static HydrationHash = "7d9k";
    /** Value read only by the generated watcher getter. */
    value = 0;
    onCreated() {
        super.onCreated();
        this.$onValueChange_watcher = new Watcher(function () {
            trackGetOne(this, 'value');
            return this.value;
        }, this.onValueChange, this);
    }
    onConnected() {
        super.onConnected();
        this.$onValueChange_watcher.connect();
    }
    onWillDisconnect() {
        super.onWillDisconnect();
        this.$onValueChange_watcher.disconnect();
    }
    onValueChange(value) {
        console.log(value);
    }
}
