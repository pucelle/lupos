import { Component, TemplateSlot, SlotPosition, CompiledTemplateResult, TemplateMaker, HTMLMaker, ForBlock } from 'lupos.html';
import { trackGetOne, trackGet } from "lupos";
const $html_0 = /*#__PURE__*/ new HTMLMaker(" ");
/*
<root>${n + this.prop}</root>
*/ const $template_0 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
/*
<root>${n + index + this.prop}</root>
*/ const $template_1 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
const $html_2 = /*#__PURE__*/ new HTMLMaker("<!----><!--mAEi-->");
/*
<root>
    <lu:for ${[1,2,3]} />
</root>
*/ const $template_2 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_2.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("mAEi");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("mAEi"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn($context.renderItem);
    $block_0.updateData([1, 2, 3]);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
const $html_3 = /*#__PURE__*/ new HTMLMaker("<!----><!--sZqD-->");
/*
<root>
    <lu:for ${[1,2,3]} />
</root>
*/ const $template_3 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_3.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("sZqD");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("sZqD"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn((n) => $context.renderItem(n));
    $block_0.updateData([1, 2, 3]);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
const $html_4 = /*#__PURE__*/ new HTMLMaker("<!----><!--jx00-->");
/*
<root>
    <lu:for ${[1,2,3]} />
</root>
*/ const $template_4 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_4.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("jx00");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("jx00"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn((n, index) => $context.renderItemWithIndex(n, index));
    $block_0.updateData([1, 2, 3]);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
const $html_5 = /*#__PURE__*/ new HTMLMaker("<!----><!--NV6d-->");
/*
<root>
    <lu:for ${n} of ${[1,2,3]} />
</root>
*/ const $template_5 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_5.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("NV6d");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("NV6d"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (n) {
        return $context.renderItem(n);
    });
    $block_0.updateData([1, 2, 3]);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
const $html_6 = /*#__PURE__*/ new HTMLMaker("<!----><!--iQhz-->");
/*
<root>
    <lu:for ${n} of ${[1,2,3]} />
</root>
*/ const $template_6 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_6.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("iQhz");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("iQhz"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (n) {
        return new CompiledTemplateResult($template_7, [
            (trackGetOne($context, "prop"), n + $context.prop)
        ], $context);
    });
    $block_0.updateData([1, 2, 3]);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${n + this.prop}</root>
*/ const $template_7 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
const $html_8 = /*#__PURE__*/ new HTMLMaker("<!----><!--ECvm-->");
/*
<root>
    <lu:for ${item, index} of ${this.items} />
</root>
*/ const $template_8 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_8.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("ECvm");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("ECvm"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (item, index) {
        return new CompiledTemplateResult($template_9, [
            (trackGetOne(item, "value"), index + ''),
            item.value,
            index
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
const $html_9 = /*#__PURE__*/ new HTMLMaker("<div> </div>");
/*
<root>
    <div .title=${index + ''}>${item.value}: ${index}</div>
</root>
*/ const $template_9 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN, $latest_1 = NaN, $latest_2 = NaN;
    let $locator = $html_9.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $node_0.firstChild;
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.title = $values[0];
                $latest_0 = $values[0];
            }
            if ($latest_1 !== $values[1] || $latest_2 !== $values[2]) {
                $node_1.data = "" + $values[1] + ": " + $values[2];
                $latest_1 = $values[1];
                $latest_2 = $values[2];
            }
        }
    };
});
const $html_10 = /*#__PURE__*/ new HTMLMaker("<!----><!--3kWU-->");
/*
<root>
    <lu:for ${[key, value], index} of ${this.entries} />
</root>
*/ const $template_10 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_10.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("3kWU");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("3kWU"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function ([key, value], index) {
        return new CompiledTemplateResult($template_11, [
            (trackGetOne(value, "value"), key),
            value.value,
            index
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>
    <div>${key}: ${value.value}: ${index}</div>
</root>
*/ const $template_11 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN, $latest_1 = NaN, $latest_2 = NaN;
    let $locator = $html_9.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $node_0.firstChild;
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0] || $latest_1 !== $values[1] || $latest_2 !== $values[2]) {
                $node_1.data = $values[0] + ": " + $values[1] + ": " + $values[2];
                $latest_0 = $values[0];
                $latest_1 = $values[1];
                $latest_2 = $values[2];
            }
        }
    };
});
const $html_12 = /*#__PURE__*/ new HTMLMaker("<!----><!--qe8u-->");
/*
<root>
    <lu:for ${{prop1, prop2}} of ${this.records} />
</root>
*/ const $template_12 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_12.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("qe8u");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("qe8u"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function ({ prop1, prop2 }) {
        return new CompiledTemplateResult($template_13, [
            prop1,
            prop2
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>
    <div>${prop1}: ${prop2}</div>
</root>
*/ const $template_13 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN, $latest_1 = NaN;
    let $locator = $html_9.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $node_0.firstChild;
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0] || $latest_1 !== $values[1]) {
                $node_1.data = $values[0] + ": " + $values[1];
                $latest_0 = $values[0];
                $latest_1 = $values[1];
            }
        }
    };
});
const $html_14 = /*#__PURE__*/ new HTMLMaker("<!----><!--omtF-->");
/*
<root>
    <lu:for ${{prop1: label, ...rest}} of ${this.records} />
</root>
*/ const $template_14 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_14.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("omtF");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("omtF"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function ({ prop1: label, ...rest }) {
        return new CompiledTemplateResult($template_15, [
            (trackGetOne(rest, "prop2"), label),
            rest.prop2
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>
    <div>${label}: ${rest.prop2}</div>
</root>
*/ const $template_15 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN, $latest_1 = NaN;
    let $locator = $html_9.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $node_0.firstChild;
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0] || $latest_1 !== $values[1]) {
                $node_1.data = $values[0] + ": " + $values[1];
                $latest_0 = $values[0];
                $latest_1 = $values[1];
            }
        }
    };
});
const $html_16 = /*#__PURE__*/ new HTMLMaker("<!----><!--SQ-q-->");
/*
<root>
    <lu:for ${item} of ${this.items} />
</root>
*/ const $template_16 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_16.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("SQ-q");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("SQ-q"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (item) {
        return new CompiledTemplateResult($template_17, [
            (trackGetOne(item, "value"), item.value > 0) ? new CompiledTemplateResult($template_18, [
                [item.value]
            ], $context) : null
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
const $html_17 = /*#__PURE__*/ new HTMLMaker("<!----><!--CTKG-->");
/*
<root>
    <lu:if ${item.value > 0} />
</root>
*/ const $template_17 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $locator = $html_17.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("CTKG");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), null, $locator.getNodes("CTKG"));
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $slot_0.update($values[0]);
        },
        parts: [
            [$slot_0, 1]
        ]
    };
});
const $html_18 = /*#__PURE__*/ new HTMLMaker("<!----><!--rp8X-->");
/*
<root>
    <lu:for ${value, index} of ${[item.value]} />
</root>
*/ const $template_18 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_18.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("rp8X");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("rp8X"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (value, index) {
        return new CompiledTemplateResult($template_19, [
            index,
            value
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${index}: ${value}</root>
*/ const $template_19 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN, $latest_1 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0] || $latest_1 !== $values[1]) {
                $node_0.data = "" + $values[0] + ": " + $values[1];
                $latest_0 = $values[0];
                $latest_1 = $values[1];
            }
        }
    };
});
const $html_20 = /*#__PURE__*/ new HTMLMaker("<!----><!--TuOb-->");
/*
<root>
    <lu:for ${n} of ${[1,2,3]} />
</root>
*/ const $template_20 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_20.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("TuOb");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("TuOb"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (n) {
        return new CompiledTemplateResult($template_21, [
            n + $latest_0
        ], $context);
    });
    $block_0.updateData([1, 2, 3]);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $latest_0 = $values[0];
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${n + prop}</root>
*/ const $template_21 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
const $html_22 = /*#__PURE__*/ new HTMLMaker("<!----><!--Tqz1-->");
/*
<root>
    <lu:for ${item} of ${this.items} />
</root>
*/ const $template_22 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_22.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("Tqz1");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("Tqz1"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (item) {
        return new CompiledTemplateResult($template_23, [
            (trackGetOne(item, "value"), item.value)
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${item.value}</root>
*/ const $template_23 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
const $html_24 = /*#__PURE__*/ new HTMLMaker("<!----><!--3JDV-->");
/*
<root>
    <lu:for ${item} of ${this.items} />
</root>
*/ const $template_24 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_24.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("3JDV");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("3JDV"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (item) {
        return new CompiledTemplateResult($template_25, [
            (trackGetOne(item, "value"), trackGetOne($context, "selection"), trackGetOne($context.selection, "value"), item.value === $context.selection.value)
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
const $html_25 = /*#__PURE__*/ new HTMLMaker("<!----><!--mDPH-->");
/*
<root>
    ${item.value === this.selection.value}
</root>
*/ const $template_25 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_25.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("mDPH");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 2, $locator.getNodes("mDPH"));
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $slot_0.update($values[0]);
                $latest_0 = $values[0];
            }
        },
        parts: [
            [$slot_0, 1]
        ]
    };
});
const $html_26 = /*#__PURE__*/ new HTMLMaker("<!----><!--j7ql-->");
/*
<root>
    <lu:for ${item} of ${this.items} />
</root>
*/ const $template_26 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_26.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("j7ql");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("j7ql"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (item) {
        return new CompiledTemplateResult($template_27, [
            (trackGetOne(item, "value"), trackGetOne($latest_0, "value"), item.value === $latest_0.value)
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $latest_0 = $values[0];
            $block_0.updateData($values[1]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
const $html_27 = /*#__PURE__*/ new HTMLMaker("<!----><!--taVz-->");
/*
<root>
    ${item.value === selection.value}
</root>
*/ const $template_27 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_27.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("taVz");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 2, $locator.getNodes("taVz"));
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $slot_0.update($values[0]);
                $latest_0 = $values[0];
            }
        },
        parts: [
            [$slot_0, 1]
        ]
    };
});
const $html_28 = /*#__PURE__*/ new HTMLMaker("<!----><!--H9CU-->");
/*
<root>
    <lu:for ${item} of ${this.getItems()} />
</root>
*/ const $template_28 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_28.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("H9CU");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("H9CU"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (item) {
        return new CompiledTemplateResult($template_29, [
            (trackGetOne(item, "value"), item.value)
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${item.value}</root>
*/ const $template_29 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
const $html_30 = /*#__PURE__*/ new HTMLMaker("<!----><!--GmzH-->");
/*
<root>
    <lu:for ${item} of ${items} />
</root>
*/ const $template_30 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_30.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("GmzH");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("GmzH"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (item) {
        return new CompiledTemplateResult($template_31, [
            (trackGetOne(item, "value"), item.value)
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${item.value}</root>
*/ const $template_31 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
const $html_32 = /*#__PURE__*/ new HTMLMaker("<!----><!--drdZ-->");
/*
<root>
    <lu:for ${item} of ${this.readonlyItems} />
</root>
*/ const $template_32 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_32.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("drdZ");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("drdZ"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (item) {
        return new CompiledTemplateResult($template_33, [
            (trackGetOne(item, "value"), item.value)
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update() {
            $block_0.updateData($context.readonlyItems);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${item.value}</root>
*/ const $template_33 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
const $html_34 = /*#__PURE__*/ new HTMLMaker("<!----><!--Vb9v-->");
/*
<root>
    <lu:for ${item} of ${items} />
</root>
*/ const $template_34 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_34.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("Vb9v");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("Vb9v"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (item) {
        return new CompiledTemplateResult($template_35, [
            (trackGetOne(item, "value"), item.value)
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${item.value}</root>
*/ const $template_35 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
const $html_36 = /*#__PURE__*/ new HTMLMaker("<!----><!--jKrE-->");
/*
<root>
    <lu:for ${item} of ${this.deepReadonlyItems} />
</root>
*/ const $template_36 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_36.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("jKrE");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("jKrE"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (item) {
        return new CompiledTemplateResult($template_37, [
            item.value
        ], $context);
    });
    $block_0.updateData($context.deepReadonlyItems);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${item.value}</root>
*/ const $template_37 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
const $html_38 = /*#__PURE__*/ new HTMLMaker("<!----><!--pD7f-->");
/*
<root>
    <lu:for ${item} of ${items} />
</root>
*/ const $template_38 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_38.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("pD7f");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("pD7f"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (item) {
        return new CompiledTemplateResult($template_39, [
            item.value
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${item.value}</root>
*/ const $template_39 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
const $html_40 = /*#__PURE__*/ new HTMLMaker("<!----><!--86K3-->");
/*
<root>
    <lu:for ${[1,2,3]} />
</root>
*/ const $template_40 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_40.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("86K3");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("86K3"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn((trackGetOne($context, "renderer"), $context.renderer));
    $block_0.updateData([1, 2, 3]);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
const $html_41 = /*#__PURE__*/ new HTMLMaker("<!----><!--ILWQ-->");
/*
<root>
    <lu:for ${item, index} of ${new Set<string>()} />
</root>
*/ const $template_41 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_41.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("ILWQ");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("ILWQ"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (item, index) {
        return new CompiledTemplateResult($template_42, [], $context);
    });
    $block_0.updateData(new Set());
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
const $html_42 = /*#__PURE__*/ new HTMLMaker("");
/*
<root />
*/ const $template_42 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $locator = $html_42.make($hydrates);
    let $node_0 = $locator;
    return {
        el: $locator.el,
        position: new SlotPosition(0, $node_0)
    };
});
const $html_43 = /*#__PURE__*/ new HTMLMaker("<!----><!--Xg0N-->");
/*
<root>
    <lu:for ${item} of ${this.items} key="value" />
</root>
*/ const $template_43 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_43.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("Xg0N");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("Xg0N"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateKey("value");
    $block_0.updateRenderFn(function (item) {
        return new CompiledTemplateResult($template_44, [
            (trackGetOne(item, "value"), item.value)
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${item.value}</root>
*/ const $template_44 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
const $html_45 = /*#__PURE__*/ new HTMLMaker("<!----><!--Bqy2-->");
/*
<root>
    <lu:for key=${item => item.value} ${item, index} of ${this.items} />
</root>
*/ const $template_45 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_45.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("Bqy2");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("Bqy2"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateKey(item => {
        trackGetOne(item, "value");
        return item.value;
    });
    $block_0.updateRenderFn(function (item, index) {
        return new CompiledTemplateResult($template_46, [
            (trackGetOne(item, "value"), index),
            item.value
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${index}: ${item.value}</root>
*/ const $template_46 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN, $latest_1 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0] || $latest_1 !== $values[1]) {
                $node_0.data = "" + $values[0] + ": " + $values[1];
                $latest_0 = $values[0];
                $latest_1 = $values[1];
            }
        }
    };
});
const $html_47 = /*#__PURE__*/ new HTMLMaker("<!----><!--MXTu-->");
/*
<root>
    <lu:for ${item} of ${this.items} key=${item => suffix + item.value} />
</root>
*/ const $template_47 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_47.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("MXTu");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("MXTu"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (item) {
        return new CompiledTemplateResult($template_48, [
            (trackGetOne(item, "value"), item.value)
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateKey($values[0]);
            $block_0.updateData($values[1]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${item.value}</root>
*/ const $template_48 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
const $html_49 = /*#__PURE__*/ new HTMLMaker("<!----><!--rOm0-->");
/*
<root>
    <lu:for ${this.items} key=${'value'} />
</root>
*/ const $template_49 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_49.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("rOm0");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("rOm0"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateKey('value');
    $block_0.updateRenderFn(item => new CompiledTemplateResult($template_50, [
        item.value
    ], $context));
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${item.value}</root>
*/ const $template_50 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
const $html_51 = /*#__PURE__*/ new HTMLMaker("<!----><!--bDGJ-->");
/*
<root>
    <lu:for ${[key, value]} of ${this.entries} key=${entry => entry[0]} />
</root>
*/ const $template_51 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_51.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("bDGJ");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("bDGJ"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateKey(entry => {
        trackGetOne(entry, 0);
        return entry[0];
    });
    $block_0.updateRenderFn(function ([key, value]) {
        return new CompiledTemplateResult($template_52, [
            (trackGetOne(value, "value"), key),
            value.value
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateData($values[0]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${key}: ${value.value}</root>
*/ const $template_52 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN, $latest_1 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0] || $latest_1 !== $values[1]) {
                $node_0.data = $values[0] + ": " + $values[1];
                $latest_0 = $values[0];
                $latest_1 = $values[1];
            }
        }
    };
});
const $html_53 = /*#__PURE__*/ new HTMLMaker("<!----><!--VOfu-->");
/*
<root>
    <lu:for ${item} of ${this.items} key=${key} />
</root>
*/ const $template_53 = /*#__PURE__*/ new TemplateMaker(function ($context, $hydrates) {
    let $locator = $html_53.make($hydrates);
    let $node_0 = $locator.childAt(0);
    let $node_1 = $locator.getMarker("VOfu");
    let $slot_0 = new TemplateSlot(new SlotPosition(1, $node_1), 1, $locator.getNodes("VOfu"));
    let $block_0 = new ForBlock($slot_0);
    $block_0.updateRenderFn(function (item) {
        return new CompiledTemplateResult($template_54, [
            (trackGetOne(item, "value"), item.value)
        ], $context);
    });
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            $block_0.updateKey($values[0]);
            $block_0.updateData($values[1]);
        },
        parts: [
            [$slot_0, 1],
            [$block_0, 1]
        ]
    };
});
/*
<root>${item.value}</root>
*/ const $template_54 = /*#__PURE__*/ new TemplateMaker(function (_$context, $hydrates) {
    let $latest_0 = NaN;
    let $locator = $html_0.make($hydrates);
    let $node_0 = $locator.childAt(0);
    return {
        el: $locator.el,
        position: new SlotPosition(1, $node_0),
        update($values) {
            if ($latest_0 !== $values[0]) {
                $node_0.data = $values[0];
                $latest_0 = $values[0];
            }
        }
    };
});
export class TestFor extends Component {
    static HydrationHash = "w7Rw";
    prop = 1;
    items = [{ value: 1 }];
    readonlyItems = [{ value: 1 }];
    deepReadonlyItems = [{ value: 1 }];
    /** Object receiver whose generated tracking property name must not become a capture. */
    selection = { value: 1 };
    /** Tuple values used by array-destructuring loop tests. */
    entries = [['key', { value: 1 }]];
    /** Object values used by object-destructuring loop tests. */
    records = [{ prop1: 'text', prop2: 1 }];
    renderer = this.renderItemWithIndex;
    getItems() {
        trackGetOne(this, "items");
        return this.items;
    }
    renderItem(n) {
        trackGetOne(this, "prop");
        return new CompiledTemplateResult($template_0, [
            n + this.prop
        ], this);
    }
    renderItemWithIndex(n, index) {
        trackGetOne(this, "prop");
        return new CompiledTemplateResult($template_1, [
            n + index + this.prop
        ], this);
    }
    testForRenderer() {
        return new CompiledTemplateResult($template_2, [], this);
    }
    testForRendererWithParameter() {
        return new CompiledTemplateResult($template_3, [], this);
    }
    testForRendererWithParameters() {
        return new CompiledTemplateResult($template_4, [], this);
    }
    testForOfRenderMethod() {
        return new CompiledTemplateResult($template_5, [], this);
    }
    testForOfInlineBody() {
        return new CompiledTemplateResult($template_6, [], this);
    }
    testForOfIndex() {
        trackGetOne(this, "items");
        trackGetOne(this.items, "");
        return new CompiledTemplateResult($template_8, [
            this.items
        ], this);
    }
    /** Render tuple entries with an index. */
    testForOfArrayDestructuring() {
        trackGetOne(this, "entries");
        trackGetOne(this.entries, "");
        return new CompiledTemplateResult($template_10, [
            this.entries
        ], this);
    }
    /** Render shorthand object properties. */
    testForOfObjectDestructuring() {
        trackGetOne(this, "records");
        trackGetOne(this.records, "");
        return new CompiledTemplateResult($template_12, [
            this.records
        ], this);
    }
    /** Render aliased and rest object properties. */
    testForOfAliasedRestDestructuring() {
        trackGetOne(this, "records");
        trackGetOne(this.records, "");
        return new CompiledTemplateResult($template_14, [
            this.records
        ], this);
    }
    testForOfNestedIf() {
        trackGetOne(this, "items");
        trackGetOne(this.items, "");
        return new CompiledTemplateResult($template_16, [
            this.items
        ], this);
    }
    testForOfLocalVariableTransferring() {
        let prop = this.prop;
        trackGetOne(this, "prop");
        return new CompiledTemplateResult($template_20, [
            prop
        ], this);
    }
    testForOfTracking() {
        trackGetOne(this, "items");
        trackGetOne(this.items, "");
        return new CompiledTemplateResult($template_22, [
            this.items
        ], this);
    }
    /** Transferred tracking must preserve member names on a context receiver. */
    testForOfTrackedPropertyReceiver() {
        trackGetOne(this, "items");
        trackGetOne(this.items, "");
        return new CompiledTemplateResult($template_24, [
            this.items
        ], this);
    }
    /** A real local receiver with the same name as a member must still be captured. */
    testForOfTrackedLocalReceiver() {
        let selection = this.selection;
        trackGet(this, "selection", "items");
        trackGetOne(this.items, "");
        return new CompiledTemplateResult($template_26, [
            selection,
            this.items
        ], this);
    }
    testForOfMethodGetTracking() {
        let $ref_0;
        $ref_0 = this.getItems();
        trackGetOne($ref_0, "");
        return new CompiledTemplateResult($template_28, [
            $ref_0
        ], this);
    }
    testForOfVariableTracking() {
        let items = this.items;
        trackGetOne(this, "items");
        trackGetOne(items, "");
        return new CompiledTemplateResult($template_30, [
            items
        ], this);
    }
    testReadonlyTracking() {
        trackGetOne(this.readonlyItems, "");
        return new CompiledTemplateResult($template_32, [], this);
    }
    testReadonlyVariableTracking() {
        let items = this.readonlyItems;
        trackGetOne(items, "");
        return new CompiledTemplateResult($template_34, [
            items
        ], this);
    }
    testDeepReadonlyTracking() {
        return new CompiledTemplateResult($template_36, [], this);
    }
    testDeepReadonlyVariableTracking() {
        let items = this.deepReadonlyItems;
        return new CompiledTemplateResult($template_38, [
            items
        ], this);
    }
    testForDynamicRenderer() {
        return new CompiledTemplateResult($template_40, [], this);
    }
    testForOfEmptyBody() {
        return new CompiledTemplateResult($template_41, [], this);
    }
    /** Preserve loop identity by a literal property name. */
    testForKeyProperty() {
        trackGetOne(this, "items");
        trackGetOne(this.items, "");
        return new CompiledTemplateResult($template_43, [
            this.items
        ], this);
    }
    /** Key callbacks infer their item and track its observed properties. */
    testForKeyCallback() {
        trackGetOne(this, "items");
        trackGetOne(this.items, "");
        return new CompiledTemplateResult($template_45, [
            this.items
        ], this);
    }
    /** A key extractor can capture a local used by a dynamic selector. */
    testForKeyLocal(suffix) {
        trackGetOne(this, "items");
        trackGetOne(this.items, "");
        return new CompiledTemplateResult($template_47, [
            item => {
                trackGetOne(item, "value");
                return suffix + item.value;
            },
            this.items
        ], this);
    }
    /** Renderer shorthand accepts the same key option as inline bodies. */
    testForKeyRenderer() {
        trackGetOne(this, "items");
        trackGetOne(this.items, "");
        return new CompiledTemplateResult($template_49, [
            this.items
        ], this);
    }
    /** Destructured loops derive keys from the full item, not its binding pattern. */
    testForKeyDestructured() {
        trackGetOne(this, "entries");
        trackGetOne(this.entries, "");
        return new CompiledTemplateResult($template_51, [
            this.entries
        ], this);
    }
    /** Mutable key options are refreshed before the corresponding data update. */
    testForKeyDynamic(key) {
        trackGetOne(this, "items");
        trackGetOne(this.items, "");
        return new CompiledTemplateResult($template_53, [
            key,
            this.items
        ], this);
    }
}
