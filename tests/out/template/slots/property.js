import { Component, TemplateSlot, SlotPosition, CompiledTemplateResult, TemplateMaker, HTMLMaker, DynamicComponentBlock } from 'lupos.html';
import { trackGetOne, trackGet, trackSetOne } from "lupos";
const $html_0 = /*#__PURE__*/ new HTMLMaker("<div com=\"n1rF\"></div>");
/*
<root>
    <Com1 .comProp=${1} />
</root>
*/ const $template_0 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new Com1($node_0);
    $com_0.comProp = 1;
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$com_0, 1]
        ]
    };
});
const $html_1 = /*#__PURE__*/ new HTMLMaker("<!----><div com></div><!---->");
/*
<root>
    <${this.UnionedCom} .comProp=${1} />
</root>
*/ const $template_1 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $com_0;
    let $locator = $html_1.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.childAt(1);
    let $node_2 = $locator.childAt(2);
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_2));
    let $block_0 = new DynamicComponentBlock(function (com) {
        $node_1 = com.el;
        $com_0 = com;
        $com_0.comProp = 1;
    }, $node_1, $slot_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.update($values[0]);
        },
        parts: [
            [$slot_0, 1]
        ]
    };
});
/*
<root>
    <${this.ConstructedCom} .comProp=${1} />
</root>
*/ const $template_2 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $com_0;
    let $locator = $html_1.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.childAt(1);
    let $node_2 = $locator.childAt(2);
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_2));
    let $block_0 = new DynamicComponentBlock(function (com) {
        $node_1 = com.el;
        $com_0 = com;
        $com_0.comProp = 1;
    }, $node_1, $slot_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.update($values[0]);
        },
        parts: [
            [$slot_0, 1]
        ]
    };
});
/*
<root>
    <Com1 ..comProp=${1} />
</root>
*/ const $template_3 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new Com1($node_0);
    $com_0.comProp = 1;
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$com_0, 1]
        ]
    };
});
const $html_4 = /*#__PURE__*/ new HTMLMaker("<div com=\"_aUk\"></div>");
/*
<root>
    <Com3 .comProp=${1} />
</root>
*/ const $template_4 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $locator = $html_4.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new Com3($node_0);
    $com_0.comProp = 1;
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$com_0, 1]
        ]
    };
});
const $html_5 = /*#__PURE__*/ new HTMLMaker("<div></div>");
/*
<root>
    <div .title=${'title'} />
</root>
*/ const $template_5 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $locator = $html_5.make($hydrates);
    let $node_0 = $locator.childAt(0);
    $node_0.title = 'title';
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0)
    };
});
/*
<root>
    <Com1 .templateResult=${this.templateResult} .templateResults=${this.templateResults} />
</root>
*/ const $template_6 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new Com1($node_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $com_0.templateResult = $values[0], trackSetOne($com_0, "templateResult");
            $com_0.templateResults = $values[1], trackSetOne($com_0, "templateResults");
        },
        parts: [
            [$com_0, 1]
        ]
    };
});
export class TestProperty extends Component {
    static HydrationHash = "mmQo";
    UnionedCom = Com1;
    ConstructedCom = Com1;
    testComponentProperty() {
        return new CompiledTemplateResult($template_0, [], this);
    }
    testUnionedDynamicComponentProperty() {
        trackGetOne(this, "UnionedCom");
        return new CompiledTemplateResult($template_1, [
            this.UnionedCom
        ], this);
    }
    testConstructedDynamicComponentProperty() {
        trackGetOne(this, "ConstructedCom");
        return new CompiledTemplateResult($template_2, [
            this.ConstructedCom
        ], this);
    }
    testForceComponentProperty() {
        return new CompiledTemplateResult($template_3, [], this);
    }
    testInterfaceMixinComponentProperty() {
        return new CompiledTemplateResult($template_4, [], this);
    }
    testElementProperty() {
        return new CompiledTemplateResult($template_5, [], this);
    }
    templateResult;
    templateResults;
    testAlwaysChangeableComponentProperty() {
        trackGet(this, "templateResult", "templateResults");
        return new CompiledTemplateResult($template_6, [
            this.templateResult,
            this.templateResults
        ], this);
    }
}
class Com1 extends Component {
    static HydrationHash = "n1rF";
    comProp = 1;
    templateResult;
    templateResults;
}
class Com2 extends Component {
    static HydrationHash = "Qx1g";
    comProp = 1;
}
class Com3 extends Component {
    static HydrationHash = "_aUk";
}
