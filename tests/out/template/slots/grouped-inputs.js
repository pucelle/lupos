import { Component, TemplateSlot, SlotPosition, CompiledTemplateResult, TemplateMaker, HTMLMaker, DynamicComponentBlock } from 'lupos.html';
import { trackGetOne, trackSetOne, trackGet, trackSet } from "lupos";
const $html_0 = /*#__PURE__*/ new HTMLMaker("<div com=\"4htH\"></div>");
/*
<root>
    <Dimensions .width=${this.size} .height=${this.size} .size=${this.size} .offset=${this.size} />
</root>
*/ const $template_0 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN, $latest_1 = NaN, $latest_2 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new Dimensions($node_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $com_0.width = $values[0];
                $com_0.height = $values[0];
                $latest_0 = $values[0];
                trackSet($com_0, "width", "height");
            }
            if ($latest_1 !== $values[0]) {
                $com_0.size = $values[0];
                $latest_1 = $values[0];
            }
            if ($latest_2 !== $values[0]) {
                $com_0.offset = $values[0];
                $latest_2 = $values[0];
                trackSetOne($com_0, "offset");
            }
        },
        parts: [
            [$com_0, 1]
        ]
    };
});
/*
<root>
    <Dimensions .width=${this.size} .offset=${this.size} .height=${this.size} />
</root>
*/ const $template_1 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN, $latest_1 = NaN, $latest_2 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new Dimensions($node_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $com_0.width = $values[0];
                $latest_0 = $values[0];
                trackSetOne($com_0, "width");
            }
            if ($latest_1 !== $values[0]) {
                $com_0.offset = $values[0];
                $latest_1 = $values[0];
                trackSetOne($com_0, "offset");
            }
            if ($latest_2 !== $values[0]) {
                $com_0.height = $values[0];
                $latest_2 = $values[0];
                trackSetOne($com_0, "height");
            }
        },
        parts: [
            [$com_0, 1]
        ]
    };
});
const $html_2 = /*#__PURE__*/ new HTMLMaker("<!----><div com></div><!---->");
/*
<root>
    <${this.Current} .width=${this.size} .height=${this.size} />
</root>
*/ const $template_2 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN, $latest_1 = NaN, $com_0;
    let $locator = $html_2.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.childAt(1);
    let $node_2 = $locator.childAt(2);
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_2));
    let $block_0 = new DynamicComponentBlock(function (com) {
        $node_1 = com.el;
        $com_0 = com;
        $latest_0 = {};
        $latest_1 = {};
    }, $node_1, $slot_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.update($values[1]);
            if ($latest_0 !== $values[0]) {
                $com_0.width = $values[0];
                $latest_0 = $values[0];
                trackSetOne($com_0, "width");
            }
            if ($latest_1 !== $values[0]) {
                $com_0.height = $values[0];
                $latest_1 = $values[0];
                trackSetOne($com_0, "height");
            }
        },
        parts: [
            [$slot_0, 1]
        ]
    };
});
/** A component with adjacent ordinary fields and two kinds of setter. */
export class Dimensions extends Component {
    static HydrationHash = "4htH";
    /** Ordinary inputs can share a write notification. */
    width = 0;
    height = 0;
    /** Both accessors observe the same backing field. */
    _size = 0;
    get size() {
        trackGetOne(this, "_size");
        return this._size;
    }
    set size(value) {
        this._size = value;
        trackSetOne(this, "_size");
    }
    /** A custom setter must keep its own notification. */
    set offset(value) {
        this.height = value + 1;
        trackSetOne(this, "height");
    }
}
/** Compare only consecutive fields with a reusable input and a known target. */
export class InputView extends Component {
    static HydrationHash = "ZcYA";
    /** A value shared by multiple slots. */
    size = 0;
    /** A replacement constructor needs its own comparison reset. */
    Current = Dimensions;
    /** One comparison and a grouped notification precede the two setters. */
    fields() {
        trackGetOne(this, "size");
        return new CompiledTemplateResult($template_0, [
            this.size
        ], this);
    }
    /** A setter between the fields prevents merging across it. */
    separated() {
        trackGetOne(this, "size");
        return new CompiledTemplateResult($template_1, [
            this.size
        ], this);
    }
    /** Constructor changes invalidate comparisons independently. */
    dynamic() {
        trackGet(this, "Current", "size");
        return new CompiledTemplateResult($template_2, [
            this.size,
            this.Current
        ], this);
    }
}
