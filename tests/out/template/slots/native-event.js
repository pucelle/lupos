import { Component, CompiledTemplateResult, TemplateMaker, SlotPosition, Events, HTMLMaker } from 'lupos.html';
import { $eventModifiers } from "lupos";
const $modifiers_1 = /*#__PURE__*/ $eventModifiers("native", "stop");
const $html_0 = /*#__PURE__*/ new HTMLMaker("<div com=\"JR86\"></div>");
/*
<root>
    <Control @click.native.stop=${e => e.clientX} @keydown.native=${e => e.key} @mouseup=${e => e.button} @@click=${id => id.toFixed()} />
</root>
*/ const $template_0 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new Control($node_0);
    let $binding_0 = new Events($node_0, $context, ["click", e => e.clientX, $modifiers_1, "keydown", e => e.key, ["native"], "mouseup", e => e.button]);
    $com_0.on("click", id => id.toFixed(), $context);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$binding_0, 1],
            [$com_0, 1]
        ]
    };
});
/** The component emitter shares a name with a native DOM event. */
class Control extends Component {
    static HydrationHash = "JR86";
}
/** Both event sources remain available on a single component tag. */
export class TestNative extends Component {
    static HydrationHash = "tA4M";
    static SlotContentType = 0;
    /** Use the host element for native handlers and the emitter for component events. */
    render() {
        return new CompiledTemplateResult($template_0, [], this);
    }
}
