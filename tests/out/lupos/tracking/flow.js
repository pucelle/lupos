import { Component } from 'lupos.html';
import { trackGet, trackSet } from "lupos";
export class TestIfStatement extends Component {
    static HydrationHash = "sjc7";
    prop1 = 0;
    prop2 = 0;
    testIf() {
        if (this.prop1)
            this.prop1;
        else {
            trackGet(this, "prop2");
            if (this.prop2)
                this.prop2;
            else
                0;
        }
        trackGet(this, "prop1");
        return 0;
    }
    testIfReturned() {
        trackGet(this, "prop1");
        if (this.prop1)
            return this.prop1;
        else {
            trackGet(this, "prop2");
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
        trackGet(this, "prop");
        switch (cond) {
            case '1': return this.prop;
            case '2': return this.prop;
        }
        return 0;
    }
    variableCond() {
        trackGet(this, "cond", "prop");
        switch (this.cond) {
            case '1': return this.prop;
            case '2': return this.prop;
        }
        return 0;
    }
    variableCase() {
        trackGet(this, "cond", "case1", "case2", "prop");
        switch (this.cond) {
            case this.case1: return this.prop;
            case this.case2: return this.prop;
        }
        return 0;
    }
}
export class TestForBlock extends Component {
    static HydrationHash = "KZIb";
    prop = 1;
    testFor() {
        for (let i = 0; i < 10; i++)
            this.prop;
        trackGet(this, "prop");
        return 0;
    }
    testForInitializer() {
        let i = this.prop;
        for (; i < 1; i++) {
            this.prop;
        }
        trackGet(this, "prop");
        return 0;
    }
    testForOfItems() {
        let list = [{ value: 1 }];
        for (let item of list) {
            item.value = 1;
            trackSet(item, "value");
        }
        for (let item of this.getList()) {
            item.prop = 1;
            trackSet(item, "prop");
        }
        for (let item of this.list) {
            item.prop = 1;
            trackSet(item, "prop");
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
        trackGet(this, "prop");
        return 0;
    }
    testForIncreasement() {
        for (let i = 0; i < this.prop; i++) {
            this.prop;
        }
        trackGet(this, "prop");
        return 0;
    }
}
export class TestWhileBlock extends Component {
    static HydrationHash = "c7cr";
    prop = 1;
    testWhile() {
        let i = 0;
        while (i < 10)
            this.prop;
        trackGet(this, "prop");
        return 0;
    }
}
export class TestDoWhileBlock extends Component {
    static HydrationHash = "n2L7";
    prop = 1;
    testDoWhile() {
        let i = 0;
        do {
            this.prop;
        } while (i < 10);
        trackGet(this, "prop");
        return 0;
    }
}
export class TestBreakStatement extends Component {
    static HydrationHash = "SNk4";
    prop1 = 0;
    prop2 = 0;
    testBreak() {
        for (let i = 0; i < 10; i++) {
            if (this.prop1)
                break;
            this.prop2;
            trackGet(this, "prop2");
        }
        trackGet(this, "prop1");
        return 0;
    }
}
export class TestContinueStatement extends Component {
    static HydrationHash = "CKVI";
    prop1 = 0;
    prop2 = 0;
    testContinue() {
        for (let i = 0; i < 10; i++) {
            if (this.prop1)
                continue;
            this.prop2;
            trackGet(this, "prop2");
        }
        trackGet(this, "prop1");
        return 0;
    }
}
export class TestAwaitStatement extends Component {
    static HydrationHash = "NwpM";
    prop1 = 1;
    prop2 = 2;
    async testAwaitTrackSplicing() {
        this.prop1;
        trackGet(this, "prop1");
        await Promise.resolve();
        this.prop2;
        return 0;
    }
    async testConditionalAwaitTrackSplicing() {
        trackGet(this, "prop1");
        if (this.prop1) {
            await Promise.resolve();
        }
        this.prop2;
        trackGet(this, "prop2");
        return 0;
    }
    async testForOfAwait() {
        for (let item of await this.asyncGetProps(this.prop1)) {
            this.prop2 = item;
        }
        trackSet(this, "prop2");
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
        trackSet(this, "prop1");
    }
    async onCreated() {
        await Promise.resolve();
        this.prop1 = 1;
        trackSet(this, "prop1");
    }
    async testAwaitVariableTracking() {
        trackGet(this, "prop1");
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
        trackGet(this, "prop1");
        yield 1;
        this.prop2;
        trackGet(this, "prop2");
    }
}
