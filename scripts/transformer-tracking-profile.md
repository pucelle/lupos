# Tracking classification and prepass results for phases 32–41

Phase 32 reran the production transformer from [phase 31](transformer-optimizations.md) on the expanded suite. Use this fresh measurement as the comparison point. Every phase compiled the same 57 fixture files and ran the transformer, tracking and template benchmarks. No runtime code changed.

## Time spent in the transformer and in the full emit

Warm medians in milliseconds. Negative percentages mean faster. Full emit includes TypeScript lowering and printing. Program construction and initial semantic checks are outside both warm measurements.

| Project | Direct 32 | Direct 41 | Change | Emit 32 | Emit 41 | Change |
| --- | --- | --- | --- | --- | --- | --- |
| fixtures | 178.0 | 157.5 | -11.5% | 259.9 | 245.6 | -5.5% |
| lupos.html | 68.0 | 48.8 | -28.2% | 111.2 | 90.0 | -19.1% |
| lupos.paint | 285.1 | 191.2 | -32.9% | 436.0 | 348.0 | -20.2% |
| ff-uix | 347.3 | 257.2 | -25.9% | 503.8 | 400.4 | -20.5% |

| Phase | fixtures | lupos.html | lupos.paint | ff-uix |
| --- | --- | --- | --- | --- |
| 32 · Probes and workloads | 178.0 | 68.0 | 285.1 | 347.3 |
| 33 · Early eligibility | 178.2 | 65.7 | 275.5 | 320.7 |
| 34 · Syntax dispatch | 180.4 | 61.6 | 252.5 | 295.9 |
| 35 · Shared collection checks | 164.6 | 74.2 | 265.5 | 315.5 |
| 36 · Parameter mapping and plans | 167.4 | 59.5 | 249.2 | 287.0 |
| 37 · Observed state | 172.5 | 64.3 | 240.4 | 307.6 |
| 38 · Filtered prepass | 165.7 | 60.4 | 245.9 | 290.5 |
| 39 · Scope indexing | 166.1 | 50.2 | 199.4 | 273.0 |
| 40 · Lazy assignments | 163.5 | 52.2 | 194.2 | 257.2 |
| 41 · Shared traversal state | 157.5 | 48.8 | 191.2 | 257.2 |

Each workload ran in a separate Node process with seven alternating pairs of plain and transformed emits. Phases were run sequentially. The measurements show run-to-run variation, so small adjacent differences are inconclusive.

## Targeted workloads

| Phase | collections-192 | calls-192 | locals-192 | manual-192 | assignments-192 |
| --- | --- | --- | --- | --- | --- |
| 32 · Probes and workloads | 21.7 | 15.6 | 9.6 | 10.5 | 7.9 |
| 33 · Early eligibility | 22.9 | 15.9 | 9.4 | 9.6 | 16.0 |
| 34 · Syntax dispatch | 20.8 | 13.6 | 8.6 | 9.2 | 9.6 |
| 35 · Shared collection checks | 20.7 | 13.1 | 9.6 | 8.5 | 8.2 |
| 36 · Parameter mapping and plans | 20.6 | 11.4 | 8.7 | 7.3 | 8.1 |
| 37 · Observed state | 21.0 | 11.8 | 5.8 | 7.4 | 6.7 |
| 38 · Filtered prepass | 19.1 | 13.1 | 8.9 | 11.5 | 9.8 |
| 39 · Scope indexing | 15.8 | 9.2 | 5.9 | 5.8 | 6.4 |
| 40 · Lazy assignments | 15.4 | 6.6 | 5.8 | 5.4 | 4.8 |
| 41 · Shared traversal state | 15.1 | 10.9 | 5.2 | 6.2 | 4.1 |

These medians measure time inside the transformer. Existing plain, fields and chains cases cover unobserved, observed and chained accesses. Each new case uses 192 sites.

## Stage counters

| Warm operation | Paint 32 | Paint 41 | ff-uix 32 | ff-uix 41 |
| --- | --- | --- | --- | --- |
| isAccess | 93919 | 11901 | 74188 | 17291 |
| getElementsAccessType | 8663 | 8388 | 6086 | 5881 |
| getAccessParts | 7735 | 144 | 6099 | 1114 |
| isWithinAssignmentTo | 16234 | 7850 | 12070 | 4120 |
| isAssignment | 106108 | 16664 | 73234 | 9541 |
| getOwnPropertyReadAccess | 3491 | 1510 | 2046 | 654 |
| getCallParameters | 2891 | 2846 | 1476 | 1465 |
| argument advancement | 7467 | 947 | 3827 | 549 |
| isReadonly | 3502 | 2515 | 2298 | 1883 |
| isOfTypescriptLib | 4636 | 3448 | 5151 | 4569 |
| getCustomTrackingItemsByNode | 53490 | 0 | 35817 | 9955 |
| manual call index enter | 85409 | 3419 | 58421 | 1992 |
| declaration candidate | 80624 | 4994 | 55261 | 2827 |
| session lookup | 602806 | 361624 | 459309 | 295688 |
| raw hash | 1004 | 33 | 2445 | 2035 |
| capture | 66 | 66 | 870 | 870 |

Instrumentation runs separately from the benchmarks. Calls include recursive and shared helper invocations. Generator advancement includes the final check for completion. A capture is a compiler operation and can be merged or eliminated later.

## Interpretation

The final direct median was lower in 36 of 42 cases. The absolute median for a small case can vary substantially between processes. These cases were slower on the first run and received three follow-up runs of the final build. No reruns replace the original measurements.

| Case | Phase 32 | Phase 41 | Extra 1 | Extra 2 | Extra 3 |
| --- | --- | --- | --- | --- | --- |
| fields-16 | 3.27 | 3.30 | 2.70 | 4.07 | 2.95 |
| repeated-16 | 2.14 | 2.73 | 1.82 | 2.54 | 1.96 |
| chains-192 | 20.72 | 24.25 | 18.37 | 22.36 | 22.28 |
| conditions-16 | 2.88 | 3.47 | 2.28 | 2.40 | 2.32 |
| methods-16 | 2.32 | 2.53 | 3.94 | 2.13 | 2.65 |
| methods-64 | 5.97 | 6.64 | 8.01 | 5.68 | 9.56 |

The median of the three extra runs remained above the fresh baseline for chains-192, methods-16 and methods-64. The original baseline was measured once, and the ranges overlap. These cases deserve another comparison before attributing any slowdown to a particular phase.

The compiler still made 66 capture calls on Paint and 870 on ff-uix before merging. Declaration registration totals also stayed at 4,626 and 2,502. The self-observation probe returned the same breakdown of positive, negative and indeterminate answers on both projects. The new call plans reduced the argument items walked from 4,741 to 599 on Paint and from 2,437 to 355 on ff-uix.

## Prepass alternatives

At phase 38, nine measurements after warmup rotated the order of three prepass implementations on each checked Program. The generic loop, filtered callbacks and direct calls took 69.4, 71.0 and 64.9 ms respectively on Paint. The same measurements on ff-uix were 50.1, 50.5 and 47.2 ms. Direct calls saved a few milliseconds in this isolated test. Filtered dispatch kept the registration API and allowed the next phase to restrict assignment collection to four syntax kinds.

## Allocations and sampled CPU

The original profiles are from phase 31. The allocation estimator includes collected samples and is divided by the number of emits. Live samples are from a separate run. They do not measure long-term retained memory. The last columns are inclusive shares of warm transformer CPU and can overlap. The ff-uix live sample increased even though its allocation estimate decreased. The total change in heap use after collection was nearly unchanged at 0.65 and 0.67 MiB in those two runs.

| Project and phase | Estimated MiB per emit | Live KiB | Emits | Tracking visit | Prepass | Area classification |
| --- | --- | --- | --- | --- | --- | --- |
| lupos.paint 31 | 41.05 | 389.5 | 3 | 30.2% | 26.7% | 15.2% |
| lupos.paint 41 | 30.17 | 298.4 | 4 | 25.6% | 20% | 19.5% |
| ff-uix 31 | 60.84 | 275.5 | 3 | 18.9% | 17.4% | 8.1% |
| ff-uix 41 | 56.64 | 639.1 | 3 | 13.6% | 9.6% | 9.2% |

Only one Program remained alive after forced collection on each of six fixture revisions. This short check can reveal a chain of retained Programs, but cannot establish long-term behavior.

## Next checks

- Repeat chains-192 and the small methods workloads against alternating baseline and candidate processes. Profile area classification separately from access classification.
- On Paint, the remaining tracking visit and area classification paths account for 25.6% and 19.5% of sampled warm CPU. Check parent-kind dispatch and collection classification before adding more caches.
- Repeat the ff-uix live heap profile over a longer watch session to distinguish persistent retention from short-lived variation.

## Tracking and template controls

| Phase | Tracking emit ms | Mixed ns | HTML create µs | Stable µs | Changed µs | KiB | Paint create µs | Stable µs | Changed µs | KiB |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 32 | 31.25 | 446.65 | 98.77 | 0.11 | 1.546 | 193.96 | 12.341 | 0.052 | 0.066 | 17.46 |
| 33 | 28.57 | 420.82 | 103.931 | 0.069 | 1.575 | 194.09 | 9.848 | 0.053 | 0.087 | 17.46 |
| 34 | 27.3 | 416.39 | 118.912 | 0.068 | 1.543 | 193.81 | 12.044 | 0.096 | 0.071 | 17.46 |
| 35 | 27.93 | 428.95 | 120.575 | 0.07 | 1.859 | 194.03 | 12.194 | 0.096 | 0.066 | 17.46 |
| 36 | 28.1 | 405.92 | 106.47 | 0.063 | 1.515 | 194.19 | 11.256 | 0.061 | 0.068 | 17.46 |
| 37 | 25.97 | 423.39 | 104.388 | 0.066 | 1.683 | 194.14 | 12.473 | 0.132 | 0.067 | 17.46 |
| 38 | 26.72 | 395.63 | 107.725 | 0.073 | 1.543 | 193.97 | 12.876 | 0.116 | 0.075 | 17.46 |
| 39 | 21.08 | 404.61 | 97.966 | 0.063 | 1.475 | 193.98 | 10.857 | 0.051 | 0.065 | 17.46 |
| 40 | 24.88 | 406.7 | 99.052 | 0.062 | 1.688 | 193.98 | 11.619 | 0.056 | 0.072 | 17.46 |
| 41 | 19.87 | 435.24 | 101.544 | 0.058 | 1.695 | 193.8 | 10.861 | 0.098 | 0.068 | 17.46 |

## Correctness and reproduction

The positional parameter walker now advances to the actual next parameter. A separate build tested the correction before adding cached call plans. Rest parameters keep their existing recursive path. Spread assignment classification now starts at the spread expression so a bare identifier in an assignment target is classified as a write.

SHA-256 comparisons of all 57 JavaScript fixtures against the initial working tree found no differences after each phase and the isolated parameter fix. Emitted JavaScript length matched across all ten phases in 42 of 42 workloads. Length alone does not establish byte identity. The compiler suite passed 138 tests, including 11 new cases in [transformer-optimizations.node-test.cjs](../tests-compiler/transformer-optimizations.node-test.cjs). The web suite passed 107 tests.

Run from the Lupos root with sibling declarations available. The local raw benchmark files are .compiler-profiles/phase-32.json through phase-41.json. The profiler accepts the project names and the synthetic names in the tables.

```sh
npm run build-cli
npm run test:transformer
npm run test:compiler
npm run test:web -- --run
npm run benchmark:transformer
npm run benchmark:tracking
npm run benchmark:templates
npm run profile:transformer -- --cpu --heap --case=lupos.paint
npm run profile:transformer -- --retention --case=fixtures
npm run profile:transformer -- --stages --case=ff-uix
```
