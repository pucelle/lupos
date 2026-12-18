import { fade, Component, TransitionBinding, PartDelegator, CompiledTemplateResult, TemplateMaker, SlotPosition, HTMLMaker } from 'lupos.html';
import { trackGetOne } from "lupos";
const $html_0 = /*#__PURE__*/ new HTMLMaker("<div></div>");
/*
<root>
    <div :transition=${fade({duration: this.duration})} />
</root>
*/ const $template_0 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new TransitionBinding($node_0, $context);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $binding_0.update($values[0]);
                $latest_0 = $values[0];
            }
        },
        parts: [
            [$binding_0, 1]
        ]
    };
});
/*
<root>
    <div :transition=${fade({duration: 300})} />
</root>
*/ const $template_1 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new TransitionBinding($node_0, $context);
    $binding_0.update(fade({ duration: 300 }));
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
    <div ?:transition=${this.duration, fade({duration: this.duration})} />
</root>
*/ const $template_2 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $latest_0 = NaN, $latest_1 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $delegator_0 = new PartDelegator(() => new TransitionBinding($node_0, $context));
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0] || $latest_1 !== $values[1]) {
                $delegator_0.update($values[0], $values[1]);
                $latest_0 = $values[0];
                $latest_1 = $values[1];
            }
        },
        parts: [
            [$delegator_0, 1]
        ]
    };
});
/*
<root>
    <div ?:transition=${this.duration, fade({duration: 3000})} />
</root>
*/ const $template_3 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $delegator_0 = new PartDelegator(() => new TransitionBinding($node_0, $context));
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $delegator_0.update($values[0], fade({ duration: 3000 }));
                $latest_0 = $values[0];
            }
        },
        parts: [
            [$delegator_0, 1]
        ]
    };
});
export class TestTransitionBinding extends Component {
    static HydrationHash = "WTdG";
    duration = 300;
    testTransition() {
        trackGetOne(this, "duration");
        return new CompiledTemplateResult($template_0, [
            fade({ duration: this.duration })
        ], this);
    }
    testStaticTransition() {
        return new CompiledTemplateResult($template_1, [], this);
    }
    withQueryToken() {
        trackGetOne(this, "duration");
        return new CompiledTemplateResult($template_2, [
            this.duration, fade({ duration: this.duration })
        ], this);
    }
    withQueryTokenAndStaticContent() {
        trackGetOne(this, "duration");
        return new CompiledTemplateResult($template_3, [
            this.duration
        ], this);
    }
}
