import { fade, ClassBinding, Component, TransitionBinding, RefBinding, PartDelegator, CompiledTemplateResult, TemplateMaker, SlotPosition, HTMLMaker } from 'lupos.html';
import { trackGet, trackSet } from "lupos";
const $html_0 = /*#__PURE__*/ new HTMLMaker("<div></div>");
/*
<root>
    <div :ref=${this.refEl} />
</root>
*/ const $template_0 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new RefBinding($node_0, $context, ["el"]);
    $binding_0.update(function (refed) {
        this.refEl = refed;
        trackSet(this, "refEl");
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$binding_0, 1]
        ]
    };
});
const $html_1 = /*#__PURE__*/ new HTMLMaker("<div com=\"0\"></div>");
/*
<root>
    <ChildComponent :ref=${this.refCom} />
</root>
*/ const $template_1 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_1.make($hydrates, [ChildComponent]);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new ChildComponent($node_0);
    let $binding_0 = new RefBinding($node_0, $context, ["com"]);
    $binding_0.update(function (refed) {
        this.refCom = refed;
        trackSet(this, "refCom");
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$binding_0, 1],
            [$com_0, 1]
        ]
    };
});
/*
<root>
    <ChildComponent :ref.el=${this.refEl} />
</root>
*/ const $template_2 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_1.make($hydrates, [ChildComponent]);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new ChildComponent($node_0);
    let $binding_0 = new RefBinding($node_0, $context, ["el"]);
    $binding_0.update(function (refed) {
        this.refEl = refed;
        trackSet(this, "refEl");
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$binding_0, 1],
            [$com_0, 1]
        ]
    };
});
/*
<root>
    <ChildComponent :ref=${this.refElByType} />
</root>
*/ const $template_3 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_1.make($hydrates, [ChildComponent]);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new ChildComponent($node_0);
    let $binding_0 = new RefBinding($node_0, $context, ["el"]);
    $binding_0.update(function (refed) {
        this.refElByType = refed;
        trackSet(this, "refElByType");
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$binding_0, 1],
            [$com_0, 1]
        ]
    };
});
/*
<root>
    <ChildComponent :class="className" :ref.binding=${this.refBinding1} />
</root>
*/ const $template_4 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_1.make($hydrates, [ChildComponent]);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new ChildComponent($node_0);
    let $binding_0 = new ClassBinding($node_0);
    let $binding_1 = new RefBinding($node_0, $context, ["binding"]);
    $binding_1.setRefValue($binding_0);
    $binding_0.updateString("className");
    $binding_1.update(function (refed) {
        this.refBinding1 = refed;
        trackSet(this, "refBinding1");
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$binding_1, 1],
            [$com_0, 1]
        ]
    };
});
/*
<root>
    <div :ref=${this.refElMethod} />
</root>
*/ const $template_5 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new RefBinding($node_0, $context, ["el"]);
    $binding_0.update($context.refElMethod);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$binding_0, 1]
        ]
    };
});
/*
<root>
    <div :ref=${(el: HTMLElement) => this.refElMethod(el)} />
</root>
*/ const $template_6 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new RefBinding($node_0, $context, ["el"]);
    $binding_0.update((el) => $context.refElMethod(el));
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$binding_0, 1]
        ]
    };
});
/*
<root>
    <div :ref=${(el: HTMLElement) => this.refElMethodWithAdditionalData(el, data)} />
</root>
*/ const $template_7 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $latest_0;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new RefBinding($node_0, $context, ["el"]);
    $binding_0.update((el) => $context.refElMethodWithAdditionalData(el, $latest_0));
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $latest_0 = $values[0];
        },
        parts: [
            [$binding_0, 1]
        ]
    };
});
/*
<root>
    <ChildComponent :class="className" :ref.binding=${this.refBindingMethod} />
</root>
*/ const $template_8 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_1.make($hydrates, [ChildComponent]);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new ChildComponent($node_0);
    let $binding_0 = new ClassBinding($node_0);
    let $binding_1 = new RefBinding($node_0, $context, ["binding"]);
    $binding_1.setRefValue($binding_0);
    $binding_0.updateString("className");
    $binding_1.update($context.refBindingMethod);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$binding_1, 1],
            [$com_0, 1]
        ]
    };
});
/*
<root>
    <ChildComponent ?:transition=${this.shouldTransition, fade()} :ref.binding=${this.refBinding2} />
</root>
*/ const $template_9 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $latest_0;
    let $locator = $html_1.make($hydrates, [ChildComponent]);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new ChildComponent($node_0);
    let $delegator_0 = new PartDelegator(() => new TransitionBinding($node_0, $context), binding => {
        $binding_0.setRefValue(binding);
    });
    let $binding_0 = new RefBinding($node_0, $context, ["binding"]);
    $binding_0.update(function (refed) {
        this.refBinding2 = refed;
        trackSet(this, "refBinding2");
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $delegator_0.update($values[0], fade());
                $latest_0 = $values[0];
            }
        },
        parts: [
            [$binding_0, 1],
            [$com_0, 1],
            [$delegator_0, 1]
        ]
    };
});
/*
<root>
    <div :ref=${value} />
</root>
*/ const $template_10 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new RefBinding($node_0, $context, ["el"]);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $binding_0.update($values[0]);
        },
        parts: [
            [$binding_0, 1]
        ]
    };
});
/*
<root>
    <div :ref=${(el: HTMLElement) => this.refEl[index] = el} />
</root>
*/ const $template_11 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $latest_0;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new RefBinding($node_0, $context, ["el"]);
    $binding_0.update((el) => {
        trackSet($context.refEl, $latest_0);
        return $context.refEl[$latest_0] = el;
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $latest_0 = $values[0];
        },
        parts: [
            [$binding_0, 1]
        ]
    };
});
export class TestRefBinding extends Component {
    static HydrationHash = "NCEh";
    refEl;
    refCom;
    refElByType;
    refBinding1;
    refBinding2;
    testRefEl() {
        return new CompiledTemplateResult($template_0, [], this);
    }
    testRefCom() {
        return new CompiledTemplateResult($template_1, [], this);
    }
    testRefElModifier() {
        return new CompiledTemplateResult($template_2, [], this);
    }
    testRefElByDeclarationType() {
        return new CompiledTemplateResult($template_3, [], this);
    }
    testRefBinding() {
        return new CompiledTemplateResult($template_4, [], this);
    }
    testRefElMethod() {
        return new CompiledTemplateResult($template_5, [], this);
    }
    testRefElFunction() {
        return new CompiledTemplateResult($template_6, [], this);
    }
    refElMethod(_el) { }
    testRefElFunctionWithAdditionalData() {
        let data;
        return new CompiledTemplateResult($template_7, [
            data
        ], this);
    }
    refElMethodWithAdditionalData(_el, _data) { }
    testRefBindingMethod() {
        return new CompiledTemplateResult($template_8, [], this);
    }
    refBindingMethod(_binding) { }
    shouldTransition = true;
    testRefOptionalBinding() {
        trackGet(this, "shouldTransition");
        return new CompiledTemplateResult($template_9, [
            this.shouldTransition
        ], this);
    }
    testRefAsLocal() {
        let value;
        return new CompiledTemplateResult($template_10, [
            function (refed) {
                value = refed;
            }
        ], this);
    }
    testForRefWithIndex() {
        return [1, 2].map((_v, index) => new CompiledTemplateResult($template_11, [
            index
        ], this));
    }
}
class ChildComponent extends Component {
    static HydrationHash = "nxG5";
}
