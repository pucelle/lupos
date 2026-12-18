import { Component, CompiledTemplateResult, TemplateMaker, SlotPosition, HTMLMaker } from 'lupos.html';
import { trackGetOne } from "lupos";
const $html_0 = /*#__PURE__*/ new HTMLMaker("<div>abc</div>");
/*
<root>
    <div>${'abc'}</div>
</root>
*/ const $template_0 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0)
    };
});
const $html_1 = /*#__PURE__*/ new HTMLMaker("<div> </div>");
/*
<root>
    <div>${this.stringProp}</div>
</root>
*/ const $template_1 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_1.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $node_0.firstChild;
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_1.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
/*
<root>
    <div>${this.getStringProp()}</div>
</root>
*/ const $template_2 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_1.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $node_0.firstChild;
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_1.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
/*
<root>
    <div>${this.numericProp}</div>
</root>
*/ const $template_3 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_1.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $node_0.firstChild;
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_1.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
export class TestText extends Component {
    static HydrationHash = "xvIL";
    stringProp = '1';
    numericProp = 1;
    getStringProp() {
        trackGetOne(this, "stringProp");
        return this.stringProp;
    }
    testStaticText() {
        return new CompiledTemplateResult($template_0, [], this);
    }
    testStringProp() {
        trackGetOne(this, "stringProp");
        return new CompiledTemplateResult($template_1, [
            this.stringProp
        ], this);
    }
    testStringMethod() {
        return new CompiledTemplateResult($template_2, [
            this.getStringProp()
        ], this);
    }
    testNumericProp() {
        trackGetOne(this, "numericProp");
        return new CompiledTemplateResult($template_3, [
            this.numericProp
        ], this);
    }
}
