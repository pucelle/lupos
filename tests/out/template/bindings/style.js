import { Component, StyleBinding, CompiledTemplateResult, TemplateMaker, SlotPosition, HTMLMaker } from 'lupos.html';
import { trackGet } from "lupos";
const $html_0 = /*#__PURE__*/ new HTMLMaker("<div></div>");
/*
<root>
    <div :style="color: ${this.styleValue}" />
</root>
*/ const $template_0 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new StyleBinding($node_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $binding_0.updateString("color: " + $values[0]);
                $latest_0 = $values[0];
            }
        }
    };
});
/*
<root>
    <div :style=${`color: ${this.styleValue}`} />
</root>
*/ const $template_1 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new StyleBinding($node_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $binding_0.updateString($values[0]);
                $latest_0 = $values[0];
            }
        }
    };
});
/*
<root>
    <div :style="${this.numericValue}" />
</root>
*/ const $template_2 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new StyleBinding($node_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $binding_0.updateString("" + $values[0]);
                $latest_0 = $values[0];
            }
        }
    };
});
/*
<root>
    <div :style=${{color: this.styleValue}} />
</root>
*/ const $template_3 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new StyleBinding($node_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $binding_0.updateObject($values[0]);
                $latest_0 = $values[0];
            }
        }
    };
});
/*
<root>
    <div :style.background-color=${this.styleValue} />
</root>
*/ const $template_4 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new StyleBinding($node_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $binding_0.updateObject({ "background-color": $values[0] });
                $latest_0 = $values[0];
            }
        }
    };
});
/*
<root>
    <div :style.width.px=${this.numericValue} />
</root>
*/ const $template_5 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new StyleBinding($node_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $binding_0.updateObject({ width: $values[0] + "px" });
                $latest_0 = $values[0];
            }
        }
    };
});
/*
<root>
    <div :style.width.percent=${this.numericValue} />
</root>
*/ const $template_6 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new StyleBinding($node_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $binding_0.updateObject({ width: $values[0] + "%" });
                $latest_0 = $values[0];
            }
        }
    };
});
/*
<root>
    <div :style.background.url=${this.styleValue} />
</root>
*/ const $template_7 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new StyleBinding($node_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $binding_0.updateObject({ background: "url(" + $values[0] + ")" });
                $latest_0 = $values[0];
            }
        }
    };
});
/*
<root>
    <div style="background: ${this.styleValue}" :style.background=${this.styleValue} />
</root>
*/ const $template_8 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0, $latest_1;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new StyleBinding($node_0);
    let $binding_1 = new StyleBinding($node_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $binding_0.updateString("background: " + $values[0]);
                $latest_0 = $values[0];
            }
            if ($latest_1 !== $values[0]) {
                $binding_1.updateObject({ background: $values[0] });
                $latest_1 = $values[0];
            }
        }
    };
});
const $html_9 = /*#__PURE__*/ new HTMLMaker("<div> </div>");
/*
<root>
    <div :style.left.px=${left}>${i}</div>
</root>
*/ const $template_9 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0, $latest_1;
    let $locator = $html_9.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $node_0.firstChild;
    let $binding_0 = new StyleBinding($node_0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $binding_0.updateObject({ left: $values[0] + "px" });
                $latest_0 = $values[0];
            }
            if ($latest_1 !== $values[1]) {
                $node_1.data = $values[1];
                $latest_1 = $values[1];
            }
        }
    };
});
/*
<root>
    <div :style="color: ${'red'}" />
</root>
*/ const $template_10 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new StyleBinding($node_0);
    $binding_0.updateString("color: " + 'red');
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0)
    };
});
/*
<root>
    <div :style=${'styleValue'} />
</root>
*/ const $template_11 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new StyleBinding($node_0);
    $binding_0.updateString('styleValue');
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0)
    };
});
/*
<root>
    <div :style=${{styleName: 'styleValue'}} />
</root>
*/ const $template_12 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new StyleBinding($node_0);
    $binding_0.updateObject({ styleName: 'styleValue' });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0)
    };
});
/*
<root>
    <div :style.color=${'red'} />
</root>
*/ const $template_13 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new StyleBinding($node_0);
    $binding_0.updateObject({ color: 'red' });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0)
    };
});
export class TestStyleBinding extends Component {
    static HydrationHash = "I1OO";
    styleValue = 'red';
    numericValue = 1;
    testInterpolatedString() {
        trackGet(this, "styleValue");
        return new CompiledTemplateResult($template_0, [
            this.styleValue
        ], this);
    }
    testString() {
        trackGet(this, "styleValue");
        return new CompiledTemplateResult($template_1, [
            `color: ${this.styleValue}`
        ], this);
    }
    testQuoted() {
        trackGet(this, "numericValue");
        return new CompiledTemplateResult($template_2, [
            this.numericValue
        ], this);
    }
    testObject() {
        trackGet(this, "styleValue");
        return new CompiledTemplateResult($template_3, [
            { color: this.styleValue }
        ], this);
    }
    testModifier() {
        trackGet(this, "styleValue");
        return new CompiledTemplateResult($template_4, [
            this.styleValue
        ], this);
    }
    testPxModifier() {
        trackGet(this, "numericValue");
        return new CompiledTemplateResult($template_5, [
            this.numericValue
        ], this);
    }
    testPercentModifier() {
        trackGet(this, "numericValue");
        return new CompiledTemplateResult($template_6, [
            this.numericValue
        ], this);
    }
    testURLModifier() {
        trackGet(this, "styleValue");
        return new CompiledTemplateResult($template_7, [
            this.styleValue
        ], this);
    }
    testConflictWithStyleAttr() {
        trackGet(this, "styleValue");
        return new CompiledTemplateResult($template_8, [
            this.styleValue
        ], this);
    }
    testStylesInFor() {
        let rendered = [];
        for (let i = 0; i < 10; i++) {
        }
        let left = 0;
        for (let i = 0; i < 10; i++) {
            if (i % 2 === 0) {
                rendered.push(new CompiledTemplateResult($template_9, [
                    left,
                    i
                ], this));
            }
        }
        return rendered;
    }
}
export class TestStaticStyleBinding extends Component {
    static HydrationHash = "f_uW";
    testInterpolatedString() {
        return new CompiledTemplateResult($template_10, [], this);
    }
    testString() {
        return new CompiledTemplateResult($template_11, [], this);
    }
    testObject() {
        return new CompiledTemplateResult($template_12, [], this);
    }
    testModifier() {
        return new CompiledTemplateResult($template_13, [], this);
    }
}
