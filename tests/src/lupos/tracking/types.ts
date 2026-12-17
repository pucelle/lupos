import {effect, MethodsObserved, Observed, UnObserved, GetObserved, SetObserved, Connectable, getIncrementalId} from '../../../../web/out'
import {Component} from 'lupos.html'


export class TestObservedVariableType {

	variables() {
		var a = {value:1} as Observed<{value: number}>
   		var b: Observed<{value: number}> = {value:1}
		var c = b

		return a.value
			+ b.value
			+ c.value
	}

	VariableObjectDeconstructedAssignment() {
		var o = {prop:{value:1}} as Observed<{prop:{value: number}}>
   		var {prop} = o

		return prop.value
	}

	variableArrayDeconstructedAssignment() {
		var a = [{value:1}] as Observed<{value: number}[]>
   		var [item] = a

		return item.value
	}

	variableArrayDeconstructedAssignmentOfElements() {
		var a: Observed<{value: number}> = {value: 1}
		var b: Observed<{value: number}> = {value: 1}
		var [c, d] = [a, b]
		return c.value + d.value
	}

	variableObjectDeconstructedAssignmentOfElements() {
		var a: Observed<{value: number}> = {value: 1}
		var b: Observed<{value: number}> = {value: 1}
		var {a: c, b: d} = {a, b}
		return c.value + d.value
	}

	variableGetter() {
		var a: Observed<{get b(): number}> = {get b(){return 1}}
		return a.b
	}

	variableInstanceGetter() {
		var a: Observed<ObservedHasGetter> = new ObservedHasGetter()
		return a.b
	}

}

class ObservedHasGetter {
	get b(): number {
		return 1
	}
}


export class TestObservedParameter {

	prop: {value: number} = {value: 1}

	parameterAs(a = {value:1} as Observed<{value: number}>) {
		return a.value
	}

	parameterType(a: Observed<{value: number}>) {
		return a.value
	}

	parameterThis(this: Observed<TestObservedParameter>) {
		return this.prop.value
	}
}


export class TestObservedPropertyAtUnobserved {

	observedTypeProp: Observed<{value: number}> = {value: 1}
	observedInitProp = {value: 1} as Observed<{value: number}>
	unObservedProp: {value: number} = {value: 1}

	getObservedTypePropValue() {
		return this.observedTypeProp.value
	}

	getObservedInitPropValue() {
		return this.observedInitProp.value
	}

	getAsProp() {
		return (this.unObservedProp as Observed<{value: number}>).value
	}
}


export class TestObservedProperty extends Component {

	prop = {value: 1}

	getPropValueUseMethod() {
		return this.getPropValue(this.prop)
	}

	getPropValue(prop: Observed<{value: number}>) {
		return prop.value
	}

	getObservedPropResetType() {
		return (this.prop as {value: number}).value
	}

	expressionDistinct() {
		return this.prop.value + (this.prop as Observed<{value: number}>).value
	}
}


export class TestArrayMapObservedParameter {

	prop: {value: number}[] = [{value:1}]

	arrowFnImplicitReturn() {
		return this.prop.map((v: Observed<{value: number}>) => v.value).join('')
	}

	arrowFnBlockBody() {
		return this.prop.map((v: Observed<{value: number}>) => {return v.value}).join('')
	}

	normalFn() {
		return this.prop.map(function(v: Observed<{value: number}>){return v.value}).join('')
	}
}


export class TestMethodReturnedType extends Component {

	prop: {value: string} = {value: 'Text'}

	getNormalItem(): {value: string} {
		return this.prop
	}

	getValueUseMethod() {
		var item = this.getNormalItem() as Observed<{value: string}>
		return item.value
	}

	getValueUseMethodSingleExp() {
		return (this.getNormalItem() as Observed<{value: string}>).value
	}

	getValueOfObservedMethodReturn1() {
		var item = this.getObservedItem()
		return item.value
	}

	getValueOfObservedMethodReturned2() {
		return this.getObservedItem().value
	}

	getObservedItem(): Observed<{value: string}> {
		return this.prop
	}

	getValueUseObservedInstance() {
		return this.getInstance().prop.value
	}

	getInstance(): TestMethodReturnedType {
		return this
	}
}


/** Generic getter whose contents are observed independently of its wrapper. */
declare class GenericObservedGetter<T> {

	/** Return the instantiated value type, not the declaration's generic parameter. */
	get value(): T
}

/** Generic getter that explicitly disables observation of its contents. */
declare class GenericUnObservedGetter<T> {

	/** Keep the explicit opt-out even when T is an observed class. */
	get value(): UnObserved<T>
}

/** Base observation marker inherited by a generic getter's result. */
class GenericLoaderBase implements Observed {

	/** First asynchronously populated property. */
	profiles: number | undefined = undefined

	/** Second asynchronously populated property. */
	itemGrader: number | undefined = undefined
}

/** Inherit observation as StatWeightsLoader does from APILoader. */
class GenericObservedLoader extends GenericLoaderBase {}


/** Cover observation of instantiated generic getter results. */
export class TestGenericGetterReturnedType {

	/** Track a direct property read through an unobserved wrapper. */
	direct(holder: GenericObservedGetter<GenericObservedLoader>) {
		return holder.value.profiles
	}

	/** Capture both destructured keys before an early return can skip dependencies. */
	destructured(holder: GenericObservedGetter<GenericObservedLoader>) {
		let {profiles, itemGrader} = holder.value
		if (profiles === undefined || itemGrader === undefined) {
			return null
		}

		return profiles + itemGrader
	}

	/** Preserve inference through nullable generic results and non-null assertions. */
	nullable(holder: GenericObservedGetter<GenericObservedLoader | null>) {
		let {profiles, itemGrader} = holder.value!
		return [profiles, itemGrader]
	}

	/** An explicit getter opt-out must take precedence over the inferred result type. */
	unObserved(holder: GenericUnObservedGetter<GenericObservedLoader>) {
		let {profiles, itemGrader} = holder.value
		return [profiles, itemGrader]
	}

	/** A plain generic result must not become observed just because it is instantiated. */
	plain(holder: GenericObservedGetter<{profiles: number, itemGrader: number}>) {
		let {profiles, itemGrader} = holder.value
		return profiles + itemGrader
	}
}


export class TestClassTypeParameter<T extends Observed<{value: number}>> {

	getItems(item: T) {
		return item.value
	}

	setItems(item: T) {
		item.value = 1
	}
}


interface ObservedInterface extends Observed{
	value: number
}

export class TestObservedInterface {

	getItems(item: ObservedInterface) {
		return item.value
	}

	setItems(item: ObservedInterface) {
		item.value = 1
	}
}


export class TestMethodsObserved implements Observed {

	listData: ListMap = new ListMap()

	getListItem(key: number) {
		return this.listData.get(key)
	}

	addListItem(key: number, value: number) {
		this.listData.set(key, value)
	}

	getListItemAsVariable(key: number) {
		let listData = this.listData
		return listData.get(key)
	}

	addListItemAsVariable(key: number, value: number) {
		let listData = this.listData
		listData.set(key, value)
	}
}

class ListMap implements MethodsObserved<'get', 'set'> {
	get(key: number) {
		return key
	}
	set(key: number, value: number) {
		return key + value
	}
}


export class TestPropertyOfMethodsObserved implements Connectable {

	/** Order observers by instance creation. */
	readonly iid = getIncrementalId()

	data: Observed<AnyMethodsObserved> = new AnyMethodsObserved()

	onCreated() {}
	onConnected() {}
	onWillDisconnect() {}

	getItem() {
		return this.data.get()
	}

	addItem() {
		this.data.set(1)
	}

	getItemAsVariable() {
		let data = this.data
		return data.get()
	}

	addItemAsVariable() {
		let data = this.data
		data.set(1)
	}

	getItemAsParameter(data: Observed<AnyMethodsObserved>) {
		return data.get()
	}

	addItemAsParameter(data: Observed<AnyMethodsObserved>) {
		data.set(1)
	}

	mergeGetKeys() {
		this.data.value
		return this.data.get()
	}

	nullableDataGet() {
		let data: Observed<AnyMethodsObserved> | null = new AnyMethodsObserved()
		return data?.get()
	}

	@effect
	setOverlapSetKeys() {
		let a = this.data.get()
		this.data.set(a)
	}
}

class AnyMethodsObserved implements MethodsObserved<'get', 'set'> {
	value: number = 1
	get() {
		return this.value
	}
	set(value: number) {
		this.value = value
	}
}


export class TestEffectDecorator extends Component {

	value: number = 1

	@effect onChange() {
		this.value = this.value + 1
	}
}


export class TestParameterGetSetObserved extends Component {
	toGet: {value: number} = {value: 0}
	toSet: {value: number} = {value: 0}

	testGetOfFunction() {
		parameterGetObservedFunction(this.toGet)
		return 1
	}

	testGetOfSpreadParameter() {
		parameterGetObservedSpread(this.toGet)
		return 1
	}

	testGetOfDeconstructedObject() {
		parameterGetObservedDeconstructedObject({param: this.toGet})
		return 1
	}

	testGetOfDeconstructedArray() {
		parameterGetObservedDeconstructedArray([this.toGet])
		return 1
	}

	testGetOfStaticMethod() {
		ParameterSetObservedTestClass.parameterGetObservedStaticMethod(this.toGet)
		return 1
	}

	testGetOfMethod() {
		new ParameterSetObservedTestClass(this.toGet).parameterGetObservedMethod(this.toGet)
		return 1
	}

	testGetOfClassConstructor() {
		new ParameterSetObservedTestClass(this.toGet)
		return 1
	}

	testSetOfFunction() {
		parameterSetObservedFunction(this.toSet)
	}

	testSetOfStaticMethod() {
		ParameterSetObservedTestClass.parameterSetObservedStaticMethod(this.toSet)
	}

	testSetOfMethod() {
		new ParameterSetObservedTestClass(this.toGet).parameterSetObservedMethod(this.toSet)
	}
}

function parameterGetObservedFunction(get: GetObserved<{value: number}>) {
	return get.value
}
function parameterGetObservedSpread(...gets: GetObserved<{value: number}>[]) {
	return gets[0].value
}
function parameterGetObservedDeconstructedObject(gets: {param: GetObserved<{value: number}>}) {
	return gets.param.value
}
function parameterGetObservedDeconstructedArray(gets: [GetObserved<{value: number}>]) {
	return gets[0].value
}
function parameterSetObservedFunction(set: SetObserved<{value: number}>) {
	set.value = 1
}

class ParameterSetObservedTestClass {
	static parameterGetObservedStaticMethod(get: GetObserved<{value: number}>) {
		return get.value
	}
	static parameterSetObservedStaticMethod(set: SetObserved<{value: number}>) {
		set.value = 1
	}
	constructor(get: GetObserved<{value: number}>) {
		get.value
	}
	parameterGetObservedMethod(get: GetObserved<{value: number}>) {
		return get.value
	}
	parameterSetObservedMethod(set: SetObserved<{value: number}>) {
		set.value = 1
	}
}


export class TestUnObserved extends Component {

	prop: {value: number} = {value: 1}
	readonly unObservedProp: UnObserved<{value: number}> = {value: 1}

	readAsUnObserved() {
		return (this as UnObserved<TestUnObserved>).prop
	}

	readThisAsUnObservedParameter(this: UnObserved<TestUnObserved>) {
		return this.prop
	}

	writeAsUnObserved() {
		(this as UnObserved<TestUnObserved>).prop.value = 1
	}

	writeThisUnObservedParameter(this: UnObserved<TestUnObserved>) {
		this.prop.value = 1
	}
	
	readUnObservedPropValue() {
		return this.unObservedProp.value
	}

	writeUnObservedPropValue() {
		this.unObservedProp.value = 1
	}

	assignUnObservedPropValue() {
		Object.assign(this.unObservedProp, {value: 1})
	}

	unObservedOfObservedPropertyGetting() {
		let o: {prop: ObservedProp} = {prop: {value: 1}}
		let prop = o.prop as UnObserved<ObservedProp>
		return prop.value
	}
	
	unObservedParameter(data: UnObserved<ObservedData>) {
		return data.prop.value
	}
}

interface ObservedProp extends Observed {
	value: number
}

interface ObservedData extends Observed {
	prop: ObservedProp
}


export class TestUnObservedImplements extends Component implements UnObserved {

	prop: {value: number} = {value: 1}

	read() {
		return this.prop
	}

	write() {
		this.prop.value = 1
	}
}
