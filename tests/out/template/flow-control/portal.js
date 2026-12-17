import { Component, CompiledTemplateResult, TemplateMaker, SlotPosition, HTMLMaker } from 'lupos.html';
const $html_0 = /*#__PURE__*/ new HTMLMaker("<!----><template><div>Portal Content</div></template>");
/*
<root>
    <lu:portal>
        <div>Portal Content</div>
    </lu:portal>
</root>
*/ const $template_0 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0)
    };
});
export class TestPortal extends Component {
    static HydrationHash = "J61U";
    testPortal() {
        return new CompiledTemplateResult($template_0, [], this);
    }
}
