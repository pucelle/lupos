import { Component, CompiledTemplateResult, TemplateMaker, SlotPosition, HTMLMaker } from 'lupos.html';
const $html_0 = /*#__PURE__*/ new HTMLMaker("");
/*
<root>
    <template class="className" />
</root>
*/ const $template_0 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $context.el;
    $node_0.classList.add("className");
    return {
        el: $locator.el,
        position: new SlotPosition(0, $node_0)
    };
});
const $html_1 = /*#__PURE__*/ new HTMLMaker("<svg><path></path></svg>", true);
/*
<root>
    <svg>
        <path />
    </svg>
</root>
*/ const $template_1 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $locator = $html_1.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0)
    };
});
const $html_2 = /*#__PURE__*/ new HTMLMaker("<div com=\"VOaH\"></div>");
const $html_3 = /*#__PURE__*/ new HTMLMaker("<div com=\"qlJ2\"></div>");
export class TestTemplateOutput extends Component {
    static HydrationHash = "R5zn";
    prop = 1;
    readonlyProp = 1;
    testTemplate() {
        return new CompiledTemplateResult($template_0, [], this);
    }
    testSVG() {
        return new CompiledTemplateResult($template_1, [], this);
    }
    testLocalClass() {
        /*
        <root>
            <ChildClass />
        </root>
        */ const $template_2 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
            let $locator = $html_2.make($hydrates);
            let $node_0 = $locator.childAt(0);
            let $com_0 = new ChildClass($node_0);
            return {
                el: $locator.el,
                position: new SlotPosition(1, $node_0),
                parts: [
                    [$com_0, 1]
                ]
            };
        });
        class ChildClass extends Component {
            static HydrationHash = "VOaH";
        }
        return new CompiledTemplateResult($template_2, [], this);
    }
    testLocalVariable() {
        /*
        <root>
            <ChildVariable />
        </root>
        */ const $template_3 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
            let $locator = $html_3.make($hydrates);
            let $node_0 = $locator.childAt(0);
            let $com_0 = new ChildVariable($node_0);
            return {
                el: $locator.el,
                position: new SlotPosition(1, $node_0),
                parts: [
                    [$com_0, 1]
                ]
            };
        });
        class ChildClass extends Component {
            static HydrationHash = "qlJ2";
        }
        const ChildVariable = ChildClass;
        return new CompiledTemplateResult($template_3, [], this);
    }
}
