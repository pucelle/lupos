import { Component } from 'lupos.html';
import { trackSetOne, trackGetOne } from "lupos";
export class TestOptimizing extends Component {
    static HydrationHash = "u4ON";
    prop = { value: 1 };
    moveConditionalConditionOutward() {
        if (this.prop) { }
        trackGetOne(this, "prop");
        return 0;
    }
    moveConditionalConditionOutwardInterrupted() {
        trackGetOne(this, "prop");
        if (this.prop) {
            return;
        }
        return 0;
    }
    eliminateOwnRepetitiveAfterReturn() {
        this.prop;
        trackGetOne(this, "prop");
        if (1) {
            return;
        }
        this.prop;
        return 0;
    }
    *persistOwnRepetitiveAfterYield() {
        this.prop;
        trackGetOne(this, "prop");
        yield 0;
        this.prop;
        trackGetOne(this, "prop");
    }
    async persistOwnRepetitiveAfterAwait() {
        this.prop;
        trackGetOne(this, "prop");
        await Promise.resolve();
        this.prop;
        return 0;
    }
    eliminateRepetitiveProp() {
        this.prop;
        if (1) {
            this.prop;
        }
        trackGetOne(this, "prop");
        return 0;
    }
    eliminateRepetitivePropAfterReturn() {
        if (1) {
            return 0;
        }
        this.prop;
        trackGetOne(this, "prop");
        if (1) {
            return this.prop;
        }
        return 0;
    }
    mergeAllIfElseBranches() {
        if (1) {
            this.prop;
        }
        else if (1) {
            this.prop;
        }
        else {
            this.prop;
        }
        trackGetOne(this, "prop");
        return 0;
    }
    preventMergeIfForContinued() {
        let $written_0 = false;
        for (let i = 0; i < 1; i++) {
            if (1) {
                if (i) {
                    continue;
                }
                this.prop = { value: 2 };
                $written_0 = true;
            }
            else {
                this.prop = { value: 2 };
                $written_0 = true;
            }
        }
        if ($written_0) {
            trackSetOne(this, "prop");
        }
    }
    preventMergeIfOnlyBranch() {
        if (1) {
            this.prop;
            trackGetOne(this, "prop");
        }
        return 0;
    }
    mergeAllSwitchCaseBranches() {
        var a = '';
        switch (a) {
            case '1':
                this.prop;
                break;
            case '2':
                this.prop;
                break;
            default:
                this.prop;
        }
        trackGetOne(this, "prop");
        return 0;
    }
    mergeNoDefaultSwitchCaseBranches() {
        var a = '';
        switch (a) {
            case '1':
                this.prop;
                trackGetOne(this, "prop");
                break;
            case '2':
                this.prop;
                trackGetOne(this, "prop");
                break;
        }
        return 0;
    }
    mergeReturnedSwitchCaseBranches() {
        var a = '';
        switch (a) {
            case '1':
                trackGetOne(this, "prop");
                return this.prop;
            case '2':
                trackGetOne(this, "prop");
                return this.prop;
        }
        return 0;
    }
    mergeAllConditionalBranches() {
        1 ? this.prop : this.prop;
        trackGetOne(this, "prop");
        return 0;
    }
    mergeAllBinaryBranches() {
        this.prop && this.prop || this.prop;
        trackGetOne(this, "prop");
        return 0;
    }
    eliminateContentByConditionBinaryAndRight() {
        if (this.prop && (trackGetOne(this.prop, "value"), this.prop.value) && this.prop) {
            this.prop.value;
        }
        trackGetOne(this, "prop");
        return 0;
    }
    avoidEliminatingSameNameButDifferentVariable() {
        let prop = { value: 1 };
        prop.value;
        if (1) {
            let prop = { value: 2 };
            prop.value;
            trackGetOne(prop, "value");
        }
        trackGetOne(prop, "value");
        return 0;
    }
    eliminateEquivalentNormalizedAccesses() {
        this.prop.value;
        this['prop'].value;
        this["prop"].value;
        (this.prop).value;
        this.prop.value;
        this.prop.value;
        trackGetOne(this, "prop");
        trackGetOne(this.prop, "value");
        return 0;
    }
    preserveOptionalChainIdentity() {
        this.prop?.value;
        this.prop.value;
        trackGetOne(this, "prop");
        trackGetOne(this.prop, "value");
        return 0;
    }
    moveIterationInitializerOutward() {
        let i = this.prop.value;
        for (; i < 1; i++) { }
        trackGetOne(this, "prop");
        trackGetOne(this.prop, "value");
        return 0;
    }
    moveInternalReturnedIterationInitializerOutward() {
        let i = this.prop.value;
        trackGetOne(this, "prop");
        trackGetOne(this.prop, "value");
        for (; i < 1; i++) {
            return;
        }
        return 0;
    }
    moveIterationConditionOutward() {
        for (let i = 0; i < this.prop.value; i++) { }
        trackGetOne(this, "prop");
        trackGetOne(this.prop, "value");
        return 0;
    }
    moveIterationIncreasementOutward() {
        for (let i = 0; i < 1; (i += this.prop.value, trackGetOne(this, "prop"), trackGetOne(this.prop, "value"))) { }
        return 0;
    }
    moveForIterationContentTrackingOuter() {
        let $tracked_0 = false;
        let $receiver_0;
        let $previous_0;
        for (let i = 0; i < 1; i++) {
            this.prop.value;
            $tracked_0 || (trackGetOne(this, "prop"), $tracked_0 = true);
            $previous_0 !== ($receiver_0 = this.prop) && trackGetOne($previous_0 = $receiver_0, "value");
        }
        return 0;
    }
    moveWhileIterationContentTrackingOuter() {
        let index = 0;
        let $tracked_0 = false;
        let $receiver_0;
        let $previous_0;
        while (index < 1) {
            this.prop.value;
            $tracked_0 || (trackGetOne(this, "prop"), $tracked_0 = true);
            $previous_0 !== ($receiver_0 = this.prop) && trackGetOne($previous_0 = $receiver_0, "value");
        }
        return 0;
    }
    preventMovingIterationConditionWhenIncludesLocalVariables() {
        let props = [this.prop];
        for (let i = 0; (trackGetOne(props, i), trackGetOne(props[i], "value"), i < props[i].value); i++) { }
        trackGetOne(this, "prop");
        return 0;
    }
    preventMovingIterationContentWhenIncludesLocalVariables() {
        let props = [this.prop];
        for (let i = 0; i < 1; i++) {
            props[i].value;
            trackGetOne(props, i);
            trackGetOne(props[i], "value");
        }
        trackGetOne(this, "prop");
        return 0;
    }
    moveArrayMapContentTrackingOuter() {
        let a = [0];
        let $tracked_0 = false;
        let $receiver_0;
        let $previous_0;
        a.map(v => {
            $tracked_0 || (trackGetOne(this, "prop"), $tracked_0 = true);
            $previous_0 !== ($receiver_0 = this.prop) && trackGetOne($previous_0 = $receiver_0, "value");
            return v + this.prop.value;
        });
        return 0;
    }
    preventTrackingOfCallback() {
        this.prop.value = 1;
        trackSetOne(this.prop, "value");
        return () => {
            this.prop.value = 2;
            trackSetOne(this.prop, "value");
        };
    }
}
