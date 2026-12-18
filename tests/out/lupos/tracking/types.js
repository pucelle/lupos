import { MethodsObserved, Observed, UnObserved, GetObserved, SetObserved, Connectable, getIncrementalId } from '../../../../web/out';
import { Component } from 'lupos.html';
import { Effector, trackGetOne, trackSetOne } from "lupos";
export class TestObservedVariableType {
    variables() {
        var a = { value: 1 };
        var b = { value: 1 };
        var c = b;
        trackGetOne(a, "value");
        trackGetOne(b, "value");
        trackGetOne(c, "value");
        return a.value
            + b.value
            + c.value;
    }
    VariableObjectDeconstructedAssignment() {
        var o = { prop: { value: 1 } };
        var { prop } = o;
        trackGetOne(o, "prop");
        trackGetOne(prop, "value");
        return prop.value;
    }
    variableArrayDeconstructedAssignment() {
        var a = [{ value: 1 }];
        var [item] = a;
        trackGetOne(a, 0);
        trackGetOne(item, "value");
        return item.value;
    }
    variableArrayDeconstructedAssignmentOfElements() {
        var a = { value: 1 };
        var b = { value: 1 };
        var [c, d] = [a, b];
        trackGetOne(c, "value");
        trackGetOne(d, "value");
        return c.value + d.value;
    }
    variableObjectDeconstructedAssignmentOfElements() {
        var a = { value: 1 };
        var b = { value: 1 };
        var { a: c, b: d } = { a, b };
        return c.value + d.value;
    }
    variableGetter() {
        var a = { get b() { return 1; } };
        return a.b;
    }
    variableInstanceGetter() {
        var a = new ObservedHasGetter();
        return a.b;
    }
}
class ObservedHasGetter {
    get b() {
        return 1;
    }
}
export class TestObservedParameter {
    prop = { value: 1 };
    parameterAs(a = { value: 1 }) {
        trackGetOne(a, "value");
        return a.value;
    }
    parameterType(a) {
        trackGetOne(a, "value");
        return a.value;
    }
    parameterThis() {
        trackGetOne(this, "prop");
        trackGetOne(this.prop, "value");
        return this.prop.value;
    }
}
export class TestObservedPropertyAtUnobserved {
    observedTypeProp = { value: 1 };
    observedInitProp = { value: 1 };
    unObservedProp = { value: 1 };
    getObservedTypePropValue() {
        trackGetOne(this.observedTypeProp, "value");
        return this.observedTypeProp.value;
    }
    getObservedInitPropValue() {
        trackGetOne(this.observedInitProp, "value");
        return this.observedInitProp.value;
    }
    getAsProp() {
        trackGetOne(this.unObservedProp, "value");
        return this.unObservedProp.value;
    }
}
export class TestObservedProperty extends Component {
    static HydrationHash = "YYBr";
    prop = { value: 1 };
    getPropValueUseMethod() {
        trackGetOne(this, "prop");
        return this.getPropValue(this.prop);
    }
    getPropValue(prop) {
        trackGetOne(prop, "value");
        return prop.value;
    }
    getObservedPropResetType() {
        trackGetOne(this, "prop");
        trackGetOne(this.prop, "value");
        return this.prop.value;
    }
    expressionDistinct() {
        trackGetOne(this, "prop");
        trackGetOne(this.prop, "value");
        return this.prop.value + this.prop.value;
    }
}
export class TestArrayMapObservedParameter {
    prop = [{ value: 1 }];
    arrowFnImplicitReturn() {
        return this.prop.map((v) => {
            trackGetOne(v, "value");
            return v.value;
        }).join('');
    }
    arrowFnBlockBody() {
        return this.prop.map((v) => { trackGetOne(v, "value"); return v.value; }).join('');
    }
    normalFn() {
        return this.prop.map(function (v) { trackGetOne(v, "value"); return v.value; }).join('');
    }
}
export class TestMethodReturnedType extends Component {
    static HydrationHash = "Rq2U";
    prop = { value: 'Text' };
    getNormalItem() {
        trackGetOne(this, "prop");
        return this.prop;
    }
    getValueUseMethod() {
        var item = this.getNormalItem();
        trackGetOne(item, "value");
        return item.value;
    }
    getValueUseMethodSingleExp() {
        let $ref_0;
        $ref_0 = this.getNormalItem();
        trackGetOne($ref_0, "value");
        return $ref_0.value;
    }
    getValueOfObservedMethodReturn1() {
        var item = this.getObservedItem();
        trackGetOne(item, "value");
        return item.value;
    }
    getValueOfObservedMethodReturned2() {
        let $ref_0;
        $ref_0 = this.getObservedItem();
        trackGetOne($ref_0, "value");
        return $ref_0.value;
    }
    getObservedItem() {
        trackGetOne(this, "prop");
        return this.prop;
    }
    getValueUseObservedInstance() {
        let $ref_0;
        $ref_0 = this.getInstance();
        trackGetOne($ref_0, "prop");
        trackGetOne($ref_0.prop, "value");
        return $ref_0.prop.value;
    }
    getInstance() {
        return this;
    }
}
/** Base observation marker inherited by a generic getter's result. */
class GenericLoaderBase {
    /** First asynchronously populated property. */
    profiles = undefined;
    /** Second asynchronously populated property. */
    itemGrader = undefined;
}
/** Inherit observation as StatWeightsLoader does from APILoader. */
class GenericObservedLoader extends GenericLoaderBase {
}
/** Cover observation of instantiated generic getter results. */
export class TestGenericGetterReturnedType {
    /** Track a direct property read through an unobserved wrapper. */
    direct(holder) {
        let $ref_0;
        return ($ref_0 = holder.value, trackGetOne($ref_0, "profiles"), $ref_0).profiles;
    }
    /** Capture both destructured keys before an early return can skip dependencies. */
    destructured(holder) {
        let $ref_0;
        let { profiles, itemGrader } = ($ref_0 = holder.value, trackGetOne($ref_0, "profiles"), trackGetOne($ref_0, "itemGrader"), $ref_0);
        if (profiles === undefined || itemGrader === undefined) {
            return null;
        }
        return profiles + itemGrader;
    }
    /** Preserve inference through nullable generic results and non-null assertions. */
    nullable(holder) {
        let $ref_0;
        let { profiles, itemGrader } = ($ref_0 = holder.value, trackGetOne($ref_0, "profiles"), trackGetOne($ref_0, "itemGrader"), $ref_0);
        return [profiles, itemGrader];
    }
    /** An explicit getter opt-out must take precedence over the inferred result type. */
    unObserved(holder) {
        let { profiles, itemGrader } = holder.value;
        return [profiles, itemGrader];
    }
    /** A plain generic result must not become observed just because it is instantiated. */
    plain(holder) {
        let { profiles, itemGrader } = holder.value;
        return profiles + itemGrader;
    }
}
export class TestClassTypeParameter {
    getItems(item) {
        trackGetOne(item, "value");
        return item.value;
    }
    setItems(item) {
        item.value = 1;
        trackSetOne(item, "value");
    }
}
export class TestObservedInterface {
    getItems(item) {
        trackGetOne(item, "value");
        return item.value;
    }
    setItems(item) {
        item.value = 1;
        trackSetOne(item, "value");
    }
}
export class TestMethodsObserved {
    listData = new ListMap();
    getListItem(key) {
        trackGetOne(this, "listData");
        trackGetOne(this.listData, "");
        return this.listData.get(key);
    }
    addListItem(key, value) {
        this.listData.set(key, value);
        trackSetOne(this.listData, "");
    }
    getListItemAsVariable(key) {
        let listData = this.listData;
        trackGetOne(this, "listData");
        trackGetOne(listData, "");
        return listData.get(key);
    }
    addListItemAsVariable(key, value) {
        let listData = this.listData;
        listData.set(key, value);
        trackSetOne(listData, "");
    }
}
class ListMap {
    get(key) {
        return key;
    }
    set(key, value) {
        return key + value;
    }
}
export class TestPropertyOfMethodsObserved {
    /** Order observers by instance creation. */
    iid = getIncrementalId();
    data = new AnyMethodsObserved();
    onCreated() {
        this.$setOverlapSetKeys_effector = new Effector(this.setOverlapSetKeys, this);
    }
    onConnected() {
        this.$setOverlapSetKeys_effector.connect();
    }
    onWillDisconnect() {
        this.$setOverlapSetKeys_effector.disconnect();
    }
    getItem() {
        trackGetOne(this.data, "");
        return this.data.get();
    }
    addItem() {
        this.data.set(1);
        trackSetOne(this.data, "");
    }
    getItemAsVariable() {
        let data = this.data;
        trackGetOne(data, "");
        return data.get();
    }
    addItemAsVariable() {
        let data = this.data;
        data.set(1);
        trackSetOne(data, "");
    }
    getItemAsParameter(data) {
        trackGetOne(data, "");
        return data.get();
    }
    addItemAsParameter(data) {
        data.set(1);
        trackSetOne(data, "");
    }
    mergeGetKeys() {
        this.data.value;
        trackGetOne(this.data, "");
        return this.data.get();
    }
    nullableDataGet() {
        let data = new AnyMethodsObserved();
        trackGetOne(data, "");
        return data?.get();
    }
    setOverlapSetKeys() {
        let a = this.data.get();
        this.data.set(a);
        trackSetOne(this.data, "");
    }
}
class AnyMethodsObserved {
    value = 1;
    get() {
        return this.value;
    }
    set(value) {
        this.value = value;
    }
}
export class TestEffectDecorator extends Component {
    static HydrationHash = "3wGs";
    value = 1;
    onCreated() {
        super.onCreated();
        this.$onChange_effector = new Effector(this.onChange, this);
    }
    onConnected() {
        super.onConnected();
        this.$onChange_effector.connect();
    }
    onWillDisconnect() {
        super.onWillDisconnect();
        this.$onChange_effector.disconnect();
    }
    onChange() {
        this.value = this.value + 1;
        trackSetOne(this, "value");
    }
}
export class TestParameterGetSetObserved extends Component {
    static HydrationHash = "nGb2";
    toGet = { value: 0 };
    toSet = { value: 0 };
    testGetOfFunction() {
        parameterGetObservedFunction(this.toGet);
        trackGetOne(this, "toGet");
        trackGetOne(this.toGet, "");
        return 1;
    }
    testGetOfSpreadParameter() {
        parameterGetObservedSpread(this.toGet);
        trackGetOne(this, "toGet");
        return 1;
    }
    testGetOfDeconstructedObject() {
        parameterGetObservedDeconstructedObject({ param: this.toGet });
        trackGetOne(this, "toGet");
        trackGetOne(this.toGet, "");
        return 1;
    }
    testGetOfDeconstructedArray() {
        parameterGetObservedDeconstructedArray([this.toGet]);
        trackGetOne(this, "toGet");
        trackGetOne(this.toGet, "");
        return 1;
    }
    testGetOfStaticMethod() {
        ParameterSetObservedTestClass.parameterGetObservedStaticMethod(this.toGet);
        trackGetOne(this, "toGet");
        trackGetOne(this.toGet, "");
        return 1;
    }
    testGetOfMethod() {
        new ParameterSetObservedTestClass(this.toGet).parameterGetObservedMethod(this.toGet);
        trackGetOne(this, "toGet");
        trackGetOne(this.toGet, "");
        return 1;
    }
    testGetOfClassConstructor() {
        new ParameterSetObservedTestClass(this.toGet);
        trackGetOne(this, "toGet");
        trackGetOne(this.toGet, "");
        return 1;
    }
    testSetOfFunction() {
        parameterSetObservedFunction(this.toSet);
        trackSetOne(this.toSet, "");
    }
    testSetOfStaticMethod() {
        ParameterSetObservedTestClass.parameterSetObservedStaticMethod(this.toSet);
        trackSetOne(this.toSet, "");
    }
    testSetOfMethod() {
        new ParameterSetObservedTestClass(this.toGet).parameterSetObservedMethod(this.toSet);
        trackSetOne(this.toSet, "");
    }
}
function parameterGetObservedFunction(get) {
    return get.value;
}
function parameterGetObservedSpread(...gets) {
    return gets[0].value;
}
function parameterGetObservedDeconstructedObject(gets) {
    return gets.param.value;
}
function parameterGetObservedDeconstructedArray(gets) {
    return gets[0].value;
}
function parameterSetObservedFunction(set) {
    set.value = 1;
}
class ParameterSetObservedTestClass {
    static parameterGetObservedStaticMethod(get) {
        return get.value;
    }
    static parameterSetObservedStaticMethod(set) {
        set.value = 1;
    }
    constructor(get) {
        get.value;
    }
    parameterGetObservedMethod(get) {
        return get.value;
    }
    parameterSetObservedMethod(set) {
        set.value = 1;
    }
}
export class TestUnObserved extends Component {
    static HydrationHash = "sho6";
    prop = { value: 1 };
    unObservedProp = { value: 1 };
    readAsUnObserved() {
        return this.prop;
    }
    readThisAsUnObservedParameter() {
        return this.prop;
    }
    writeAsUnObserved() {
        this.prop.value = 1;
    }
    writeThisUnObservedParameter() {
        this.prop.value = 1;
    }
    readUnObservedPropValue() {
        return this.unObservedProp.value;
    }
    writeUnObservedPropValue() {
        this.unObservedProp.value = 1;
    }
    assignUnObservedPropValue() {
        Object.assign(this.unObservedProp, { value: 1 });
    }
    unObservedOfObservedPropertyGetting() {
        let o = { prop: { value: 1 } };
        let prop = o.prop;
        return prop.value;
    }
    unObservedParameter(data) {
        trackGetOne(data.prop, "value");
        return data.prop.value;
    }
}
export class TestUnObservedImplements extends Component {
    static HydrationHash = "A-7J";
    prop = { value: 1 };
    read() {
        return this.prop;
    }
    write() {
        this.prop.value = 1;
    }
}
