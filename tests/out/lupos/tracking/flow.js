import { Component } from 'lupos.html';
import { trackGetOne, trackSetOne } from "lupos";
export class TestIfStatement extends Component {
    static HydrationHash = "sjc7";
    prop1 = 0;
    prop2 = 0;
    testIf() {
        if (this.prop1)
            this.prop1;
        else {
            trackGetOne(this, "prop2");
            if (this.prop2)
                this.prop2;
            else
                0;
        }
        trackGetOne(this, "prop1");
        return 0;
    }
    testIfReturned() {
        trackGetOne(this, "prop1");
        if (this.prop1)
            return this.prop1;
        else {
            trackGetOne(this, "prop2");
            if (this.prop2)
                return this.prop2;
            else
                return 0;
        }
    }
}
export class TestSwitchBlock extends Component {
    static HydrationHash = "rQrr";
    cond = '1';
    case1 = '1';
    case2 = '2';
    prop = 'Text';
    fixedCond() {
        let cond = '1';
        switch (cond) {
            case '1':
                trackGetOne(this, "prop");
                return this.prop;
            case '2':
                trackGetOne(this, "prop");
                return this.prop;
        }
        return 0;
    }
    variableCond() {
        trackGetOne(this, "cond");
        switch (this.cond) {
            case '1':
                trackGetOne(this, "prop");
                return this.prop;
            case '2':
                trackGetOne(this, "prop");
                return this.prop;
        }
        return 0;
    }
    variableCase() {
        trackGetOne(this, "cond");
        switch (this.cond) {
            case (trackGetOne(this, "case1"), this.case1):
                trackGetOne(this, "prop");
                return this.prop;
            case (trackGetOne(this, "case2"), this.case2):
                trackGetOne(this, "prop");
                return this.prop;
        }
        return 0;
    }
}
export class TestForBlock extends Component {
    static HydrationHash = "KZIb";
    prop = 1;
    testFor() {
        let $tracked_0 = false;
        for (let i = 0; i < 10; i++) {
            this.prop;
            $tracked_0 || (trackGetOne(this, "prop"), $tracked_0 = true);
        }
        return 0;
    }
    testForInitializer() {
        let i = this.prop;
        for (; i < 1; i++) {
            this.prop;
        }
        trackGetOne(this, "prop");
        return 0;
    }
    testForOfItems() {
        let list = [{ value: 1 }];
        for (let item of list) {
            item.value = 1;
            trackSetOne(item, "value");
        }
        for (let item of this.getList()) {
            item.prop = 1;
            trackSetOne(item, "prop");
        }
        for (let item of this.list) {
            item.prop = 1;
            trackSetOne(item, "prop");
        }
    }
    getList() {
        return [this];
    }
    get list() {
        return [this];
    }
    testForCondition() {
        for (let i = 0; i < this.prop; i++) {
            this.prop;
        }
        trackGetOne(this, "prop");
        return 0;
    }
    testForIncreasement() {
        for (let i = 0; i < this.prop; i++) {
            this.prop;
        }
        trackGetOne(this, "prop");
        return 0;
    }
}
export class TestWhileBlock extends Component {
    static HydrationHash = "c7cr";
    prop = 1;
    testWhile() {
        let i = 0;
        let $tracked_0 = false;
        while (i < 10) {
            this.prop;
            $tracked_0 || (trackGetOne(this, "prop"), $tracked_0 = true);
        }
        return 0;
    }
}
export class TestDoWhileBlock extends Component {
    static HydrationHash = "n2L7";
    prop = 1;
    testDoWhile() {
        let i = 0;
        let $tracked_0 = false;
        do {
            this.prop;
            $tracked_0 || (trackGetOne(this, "prop"), $tracked_0 = true);
        } while (i < 10);
        return 0;
    }
}
export class TestBreakStatement extends Component {
    static HydrationHash = "SNk4";
    prop1 = 0;
    prop2 = 0;
    testBreak() {
        let $tracked_0 = false;
        let $tracked_1 = false;
        for (let i = 0; i < 10; i++) {
            $tracked_0 || (trackGetOne(this, "prop1"), $tracked_0 = true);
            if (this.prop1)
                break;
            this.prop2;
            $tracked_1 || (trackGetOne(this, "prop2"), $tracked_1 = true);
        }
        return 0;
    }
}
export class TestContinueStatement extends Component {
    static HydrationHash = "CKVI";
    prop1 = 0;
    prop2 = 0;
    testContinue() {
        let $tracked_0 = false;
        let $tracked_1 = false;
        for (let i = 0; i < 10; i++) {
            $tracked_0 || (trackGetOne(this, "prop1"), $tracked_0 = true);
            if (this.prop1)
                continue;
            this.prop2;
            $tracked_1 || (trackGetOne(this, "prop2"), $tracked_1 = true);
        }
        return 0;
    }
}
export class TestAwaitStatement extends Component {
    static HydrationHash = "NwpM";
    prop1 = 1;
    prop2 = 2;
    async testAwaitTrackSplicing() {
        this.prop1;
        trackGetOne(this, "prop1");
        await Promise.resolve();
        this.prop2;
        return 0;
    }
    async testConditionalAwaitTrackSplicing() {
        trackGetOne(this, "prop1");
        if (this.prop1) {
            await Promise.resolve();
        }
        this.prop2;
        trackGetOne(this, "prop2");
        return 0;
    }
    async testForOfAwait() {
        let $written_0 = false;
        try {
            for (let item of await this.asyncGetProps(this.prop1)) {
                this.prop2 = item;
                $written_0 = true;
            }
        }
        finally {
            if ($written_0) {
                trackSetOne(this, "prop2");
            }
        }
        return 0;
    }
    async asyncGetProp(prop) {
        return prop;
    }
    async asyncGetProps(prop) {
        return [prop];
    }
    async asyncSetProps(prop) {
        await Promise.resolve();
        this.prop1 = prop;
        trackSetOne(this, "prop1");
    }
    async onCreated() {
        await Promise.resolve();
        this.prop1 = 1;
        trackSetOne(this, "prop1");
    }
    async testAwaitVariableTracking() {
        trackGetOne(this, "prop1");
        let prop = await this.asyncGetProp(this.prop1);
        return prop;
    }
}
export class TestYieldStatement extends Component {
    static HydrationHash = "CchL";
    prop1 = 1;
    prop2 = 2;
    *testYield() {
        this.prop1;
        trackGetOne(this, "prop1");
        yield 1;
        this.prop2;
        trackGetOne(this, "prop2");
    }
}
