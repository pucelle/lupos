import { Component, PropsBinding, TemplateSlot, SlotPosition, CompiledTemplateResult, TemplateMaker, DynamicComponentBlock, HTMLMaker } from 'lupos.html';
import { trackGet, trackGetOne, trackSetOne } from "lupos";
const $html_0 = /*#__PURE__*/ new HTMLMaker("<input /><div com=\"hTPe\"></div><div com></div><!---->");
/*
<root>
    <input :props=${this.input} .value=${'explicit'} />
    <Badge ..label=${'explicit'} :props=${this.badge} />
    <${this.Type} ?:props=${this.input, {label: this.input.title ?? ''}} />
</root>
*/ const $template_0 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $binding_2, $com_1;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.childAt(1);
    let $node_2 = $locator.childAt(2);
    let $node_3 = $locator.childAt(3);
    let $binding_0 = new PropsBinding($node_0, ["value"]);
    let $com_0 = new Badge($node_1);
    let $binding_1 = new PropsBinding($com_0, ["label"]);
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_3));
    let $block_0 = new DynamicComponentBlock(function (com) {
        $node_2 = com.el;
        $com_1 = com;
        $binding_2 = new PropsBinding($com_1);
    }, $node_2, $slot_0);
    $node_0.value = 'explicit';
    $com_0.label = 'explicit';
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $binding_0.update($values[0]);
            $binding_1.update($values[1]);
            $block_0.update($values[3]);
            $binding_2.update($values[2]);
        },
        parts: [
            [$com_0, 1],
            [$slot_0, 1]
        ]
    };
});
/** Public input for the component bag. */
class Badge extends Component {
    static HydrationHash = "hTPe";
    label = '';
}
/** Property bags on native, static and dynamic component tags. */
export class TestProps extends Component {
    static HydrationHash = "QQeX";
    static SlotContentType = 0;
    input = null;
    badge = {};
    Type = Badge;
    render() {
        trackGet(this, "input", "badge", "Type");
        trackGetOne(this.input, "");
        trackGetOne(this.badge, "");
        return new CompiledTemplateResult($template_0, [
            this.input,
            this.badge,
            this.input ? { label: this.input.title ?? '' } : null,
            this.Type
        ], this);
    }
    /** Native bag keys are plain data even when derived from DOM types. */
    changeTitle() {
        if (this.input) {
            this.input.title = 'updated';
            trackSetOne(this.input, "title");
        }
    }
}
