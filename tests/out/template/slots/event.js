import { Component, TemplateSlot, SlotPosition, OnBinding, PartDelegator, CompiledTemplateResult, TemplateMaker, HTMLMaker, DynamicComponentBlock, Events } from 'lupos.html';
import { trackGetOne, trackSetOne, $eventModifiers } from "lupos";
const $html_0 = /*#__PURE__*/ new HTMLMaker("<div com=\"Qd-d\"></div>");
/*
<root>
    <Com1 @connected=${this.handleEvent} />
</root>
*/ const $template_0 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new Com1($node_0);
    $com_0.on("connected", $context.handleEvent, $context);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$com_0, 1]
        ]
    };
});
/*
<root>
    <Com1 @eventName=${this.handleEvent} />
</root>
*/ const $template_1 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new Com1($node_0);
    $com_0.on("eventName", $context.handleEvent, $context);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$com_0, 1]
        ]
    };
});
const $html_2 = /*#__PURE__*/ new HTMLMaker("<div com=\"RfgV\"></div>");
/*
<root>
    <Com2 @eventName=${this.handleEvent} />
</root>
*/ const $template_2 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_2.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new Com2($node_0);
    $com_0.on("eventName", $context.handleEvent, $context);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$com_0, 1]
        ]
    };
});
const $html_3 = /*#__PURE__*/ new HTMLMaker("<!----><div com></div><!---->");
/*
<root>
    <${this.UnionedCom} @connected=${this.handleEvent} />
</root>
*/ const $template_3 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $com_0;
    let $locator = $html_3.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.childAt(1);
    let $node_2 = $locator.childAt(2);
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_2));
    let $block_0 = new DynamicComponentBlock(function (com) {
        $node_1 = com.el;
        $com_0 = com;
        $com_0.on("connected", $context.handleEvent, $context);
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
    <${this.ConstructedCom} @connected=${this.handleEvent} />
</root>
*/ const $template_4 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $com_0;
    let $locator = $html_3.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.childAt(1);
    let $node_2 = $locator.childAt(2);
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_2));
    let $block_0 = new DynamicComponentBlock(function (com) {
        $node_1 = com.el;
        $com_0 = com;
        $com_0.on("connected", $context.handleEvent, $context);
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
    <Com1 @@eventName=${this.handleEvent} />
</root>
*/ const $template_5 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new Com1($node_0);
    $com_0.on("eventName", $context.handleEvent, $context);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$com_0, 1]
        ]
    };
});
const $html_6 = /*#__PURE__*/ new HTMLMaker("<div></div>");
/*
<root>
    <div @click=${this.handleEvent} />
</root>
*/ const $template_6 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_6.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new Events($node_0, $context, ["click", $context.handleEvent]);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$binding_0, 1]
        ]
    };
});
const $modifiers_1 = /*#__PURE__*/ $eventModifiers("prevent");
const $html_7 = /*#__PURE__*/ new HTMLMaker("<button></button>");
/*
<root>
    <button @click=${this.handleEvent} @mousedown.prevent=${this.handleAnotherEvent} @mouseup=${this.booleanValue ? this.handleEvent : this.handleAnotherEvent} />
</root>
*/ const $template_7 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_7.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new Events($node_0, $context, ["click", $context.handleEvent, "mousedown", $context.handleAnotherEvent, $modifiers_1, "mouseup", (...args) => {
            $latest_0.call($context, ...args);
        }]);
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
    <Com1 @click=${this.handleEvent} @@eventName=${this.handleEvent} @mouseup=${this.handleAnotherEvent} />
</root>
*/ const $template_8 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $com_0 = new Com1($node_0);
    let $binding_0 = new Events($node_0, $context, ["click", $context.handleEvent, "mouseup", $context.handleAnotherEvent]);
    $com_0.on("eventName", $context.handleEvent, $context);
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
    <${this.UnionedCom} @click=${this.handleEvent} @mousedown=${this.handleAnotherEvent} />
</root>
*/ const $template_9 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_3.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.childAt(1);
    let $node_2 = $locator.childAt(2);
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_2));
    let $block_0 = new DynamicComponentBlock(function (com) {
        $node_1 = com.el;
        let $binding_0 = new Events($node_1, $context, ["click", $context.handleEvent, "mousedown", $context.handleAnotherEvent]);
        return $binding_0;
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
const $modifiers_2 = /*#__PURE__*/ $eventModifiers("prevent");
/*
<root>
    <div @click.prevent=${this.handleEvent} />
</root>
*/ const $template_10 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_6.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new Events($node_0, $context, ["click", $context.handleEvent, $modifiers_2]);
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
    <div @click=${this.booleanValue ? this.handleEvent : this.handleAnotherEvent} />
</root>
*/ const $template_11 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_6.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new Events($node_0, $context, ["click", (...args) => {
            $latest_0.call($context, ...args);
        }]);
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
    <div @click=${() => {this.booleanValue = true}} />
</root>
*/ const $template_12 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_6.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new Events($node_0, $context, ["click", () => { $context.booleanValue = true; trackSetOne($context, "booleanValue"); }]);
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
    <div @click=${() => this.handleEventWithParameter(this.booleanValue)} />
</root>
*/ const $template_13 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_6.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new Events($node_0, $context, ["click", () => $context.handleEventWithParameter($context.booleanValue)]);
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
    <div @click=${() => value} />
</root>
*/ const $template_14 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_6.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new Events($node_0, $context, ["click", () => $latest_0]);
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
const $html_15 = /*#__PURE__*/ new HTMLMaker("<div><!--vLqE--></div>");
/*
<root>
    <div @click=${(e: any) => value = e}>
        ${value}
    </div>
</root>
*/ const $template_15 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $latest_0 = NaN, $latest_1 = NaN;
    let $locator = $html_15.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("vLqE");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), null, $locator.getNodes("vLqE"));
    let $binding_0 = new Events($node_0, $context, ["click", (...args) => {
            $latest_0.call($context, ...args);
        }]);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $latest_0 = $values[0];
            if ($latest_1 !== $values[1]) {
                $slot_0.update($values[1]);
                $latest_1 = $values[1];
            }
        },
        parts: [
            [$binding_0, 1],
            [$slot_0, 0]
        ]
    };
});
/*
<root>
    <div @click=${this.handleEvent.bind(this)} />
</root>
*/ const $template_16 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_6.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new Events($node_0, $context, ["click", $context.handleEvent.bind($context)]);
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
    <div @click=${onClick} />
</root>
*/ const $template_17 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_6.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_0 = new Events($node_0, $context, ["click", (...args) => {
            $latest_0.call($context, ...args);
        }]);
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
    <button @click=${this.handleEvent} :on=${'mousedown', this.handleAnotherEvent, {delegate: false}, ['stop']} ?:on=${this.booleanValue, 'keydown', e => e.key} />
</root>
*/ const $template_18 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_7.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $binding_1 = new OnBinding($node_0, $context);
    let $delegator_0 = new PartDelegator(() => new OnBinding($node_0, $context));
    let $binding_0 = new Events($node_0, $context, ["click", $context.handleEvent]);
    $binding_1.update('mousedown', $context.handleAnotherEvent, { delegate: false }, ['stop']);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $delegator_0.update($values[0], 'keydown', e => e.key);
                $latest_0 = $values[0];
            }
        },
        parts: [
            [$binding_0, 1],
            [$binding_1, 1],
            [$delegator_0, 1]
        ]
    };
});
export class TestEvent extends Component {
    static HydrationHash = "yr62";
    UnionedCom = Com1;
    ConstructedCom = Com1;
    booleanValue = true;
    handleEvent() { }
    handleEventWithParameter(_value) { }
    handleAnotherEvent() { }
    testComponentEvent() {
        return new CompiledTemplateResult($template_0, [], this);
    }
    testMoreComponentEvent() {
        return new CompiledTemplateResult($template_1, [], this);
    }
    testExtendedComponentEvent() {
        return new CompiledTemplateResult($template_2, [], this);
    }
    testUnionedDynamicComponentEvent() {
        trackGetOne(this, "UnionedCom");
        return new CompiledTemplateResult($template_3, [
            this.UnionedCom
        ], this);
    }
    testConstructedDynamicComponentEvent() {
        trackGetOne(this, "ConstructedCom");
        return new CompiledTemplateResult($template_4, [
            this.ConstructedCom
        ], this);
    }
    testForceComponentEvent() {
        return new CompiledTemplateResult($template_5, [], this);
    }
    testElementEvent() {
        return new CompiledTemplateResult($template_6, [], this);
    }
    testGroupedEvents() {
        trackGetOne(this, "booleanValue");
        return new CompiledTemplateResult($template_7, [
            this.booleanValue ? this.handleEvent : this.handleAnotherEvent
        ], this);
    }
    testMixedEvents() {
        return new CompiledTemplateResult($template_8, [], this);
    }
    testDynamicComponentDOMEvents() {
        trackGetOne(this, "UnionedCom");
        return new CompiledTemplateResult($template_9, [
            this.UnionedCom
        ], this);
    }
    testEventModifier() {
        return new CompiledTemplateResult($template_10, [], this);
    }
    testDynamicEventHandler() {
        trackGetOne(this, "booleanValue");
        return new CompiledTemplateResult($template_11, [
            this.booleanValue ? this.handleEvent : this.handleAnotherEvent
        ], this);
    }
    testInlineEventHandler() {
        return new CompiledTemplateResult($template_12, [], this);
    }
    testInlineCallMethod() {
        return new CompiledTemplateResult($template_13, [], this);
    }
    testLocalReference() {
        let value = 1;
        return new CompiledTemplateResult($template_14, [
            value
        ], this);
    }
    testLocalAssignment() {
        let value;
        return new CompiledTemplateResult($template_15, [
            (e) => value = e,
            value
        ], this);
    }
    testIgnoringBound() {
        return new CompiledTemplateResult($template_16, [], this);
    }
    testLocalHandler() {
        let onClick = this.handleEvent.bind(this);
        return new CompiledTemplateResult($template_17, [
            onClick
        ], this);
    }
    /** Built-in event bindings share a target with grouped static listeners. */
    testOnBinding() {
        trackGetOne(this, "booleanValue");
        return new CompiledTemplateResult($template_18, [
            this.booleanValue
        ], this);
    }
}
class Com1 extends Component {
    static HydrationHash = "Qd-d";
}
class Com2 extends Com1 {
    static HydrationHash = "RfgV";
}
