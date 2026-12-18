# Transformer optimization results for phases 26-31

The [profiling plan](transformer-profile.md) supplies the phase 25 baseline. Each subsequent row includes the earlier changes. Times are milliseconds on the same checkout, using seven paired warm emits per workload in a fresh Node process. The whole emit includes TypeScript lowering and printing. Startup, program creation and semantic checking are outside the warm timer.

## Warm time inside the transformer

| Phase | fixtures | lupos.html | lupos.paint | ff-uix | chains-192 | conditions-192 | mixed-192 |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 25 | 221.9 | 113.9 | 461.2 | 516.4 | 32.5 | 46.4 | 144.6 |
| 26 | 222.6 | 117.4 | 460.8 | 607.3 | 34.1 | 58.8 | 109.5 |
| 27 | 196.8 | 105.3 | 394.5 | 415.4 | 38.0 | 47.7 | 99.8 |
| 28 | 188.8 | 65.2 | 307.7 | 341.6 | 31.9 | 41.2 | 105.4 |
| 29 | 179.9 | 69.3 | 286.1 | 321.3 | 27.7 | 49.3 | 66.7 |
| 30 | 188.3 | 71.1 | 288.9 | 342.6 | 36.7 | 41.6 | 62.9 |
| 31 | 209.4 | 72.3 | 303.5 | 355.1 | 27.8 | 17.4 | 61.3 |

## Phase 25 to phase 31

| Workload | Direct median change | Whole emit before | Whole emit after | Whole emit change | First direct before | First direct after |
| --- | --- | --- | --- | --- | --- | --- |
| fixtures | -5.6% | 310.3 | 294.4 | -5.1% | 1723.3 | 1205.5 |
| lupos.html | -36.6% | 163.7 | 118.4 | -27.7% | 230.8 | 177.4 |
| lupos.paint | -34.2% | 607.5 | 466.3 | -23.2% | 1264.6 | 590.8 |
| ff-uix | -31.2% | 693.5 | 525.3 | -24.2% | 1763.6 | 1972.8 |
| chains-192 | -14.4% | 40.9 | 33.8 | -17.3% | 185.6 | 145.7 |
| conditions-192 | -62.5% | 55.1 | 27.0 | -50.9% | 114.5 | 78.0 |
| mixed-192 | -57.6% | 181.7 | 82.5 | -54.6% | 635.6 | 566.0 |

Each phase was measured sequentially. First emits have a single sample per process. Small changes and isolated regressions need repeated comparisons before attributing them to a particular change.

The warm transformer median fell in 34 of 37 cases. Here are the three slower cases and the cold ff-uix outlier, followed by three extra measurements of the final build in fresh processes. The original phase results remain in the tables above.

| Measurement in ms | Phase 25 | Phase 31 | Repeat 1 | Repeat 2 | Repeat 3 |
| --- | --- | --- | --- | --- | --- |
| fields-16 | 4.07 | 4.55 | 3.42 | 3.24 | 3.59 |
| chains-16 | 4.58 | 6.40 | 6.08 | 3.43 | 3.42 |
| conditions-64 | 10.72 | 18.11 | 10.34 | 6.77 | 7.04 |
| ff-uix first direct | 1763.6 | 1972.8 | 1648.8 | 1568.0 | 1579.1 |

These repeats do not establish a consistent regression. The original baseline was not rerun in alternation, so small deltas remain uncertain.

## What changed

- **26** caches inherited read and write method names per Program. An escaped string in a type union now uses its literal value. Existing symbol resolution for calls through bracket notation is unchanged.
- **27** narrows syntax classification and member queries, reuses tracking exit handlers and avoids allocating capture groups for untouched areas.
- **28** uses compact preorder intervals, lazy child lists and the current scope's parent. It indexes manual calls in the prepass, handles common void checks directly and reduces session lookups.
- **29** indexes copied expressions and caches both native and mapped results per semantic service. Each mirror build discards its file-existence cache on completion. Resolving new imports stays with TypeScript.
- **30** marks ancestors when registering an edit and skips clean original subtrees. Generated wrappers still inspect embedded original nodes. This phase alone showed no clear wall-time improvement across the four projects.
- **31** reuses receiver hashes and dependencies, distinguishes optional access and visits areas iteratively. It skips untracked conditions and empty branches while preserving propagation from always-run template expressions.

## Mirror measurements

The ff-uix mirror host made 841 filesystem existence checks, down from 994. Original Program source lookups fell from 2,152 to 1,566. For mixed-192 the counts changed from 1,406 to 1,030 and from 2,719 to 1,812. Single traced construction times were 575 to 605 ms and 235 to 236 ms respectively. These traces show fewer lookups without establishing a startup gain.

| Sites | HTML 28 | HTML 29 | Paint 28 | Paint 29 | Mixed 28 | Mixed 29 |
| --- | --- | --- | --- | --- | --- | --- |
| 64 | 16.3 | 18.2 | 16.2 | 42.8 | 36.1 | 46.4 |
| 128 | 22.2 | 30.7 | 28.7 | 27.9 | 60.1 | 53.2 |
| 192 | 38.6 | 36.8 | 45.6 | 33.4 | 105.4 | 66.7 |
| 384 | 84.7 | 61.1 | 81.7 | 44.9 | 231.3 | 100.8 |

The mixed case has the stated number of sites in each template language. Timings are direct warm medians.

## Profiling checks

Estimated allocations are sampled MiB per warm transformed emit. The live columns show KiB from the separate live allocation sample across each run. The sampling window was two emits before and three after for both projects, and four for the synthetic cases. Live samples are noisy and do not estimate long-term retention.

| Workload | Allocated before | Allocated after | Live before | Live after | Session reads before | Session reads after |
| --- | --- | --- | --- | --- | --- | --- |
| lupos.paint | 243.2 | 41.0 | 130.0 | 389.5 | 712638 | 602806 |
| ff-uix | 129.9 | 60.8 | 714.8 | 275.5 | 522419 | 459309 |
| mixed-192 | 26.0 | 18.6 | 5908.6 | 5623.5 | 61962 | 54119 |
| conditions-192 | 7.5 | 2.5 | 456.6 | 549.9 | 98630 | 22209 |
| chains-192 | 12.2 | 6.3 | 1017.9 | 946.1 | 62023 | 49904 |

On Paint the warm probe recorded zero union expansions after cache warmup, down from 21,270. Calls to typeToString fell from 22,786 to 611. On ff-uix the corresponding counts went from 1,076 to zero and 2,334 to 654. Of the 862 warm ff-uix mirror queries and 768 mixed-192 queries, none needed a fresh span search.

The elimination probe counted entries to eliminateRepetitiveRecursively, including entries for inactive areas. Values compare phases 30 and 31.

| Workload | Calls before | Calls after | Maximum depth after | Map clones before | Map clones after |
| --- | --- | --- | --- | --- | --- |
| conditions-64 | 8450 | 193 | 129 | 129 | 1 |
| conditions-192 | 74498 | 577 | 385 | 385 | 1 |
| chains-192 | 2 | 1 | 1 | 1 | 1 |
| loops-192 | 2306 | 1153 | 7 | 384 | 192 |
| lupos.paint | 363 | 115 | 5 | 64 | 46 |
| ff-uix | 3551 | 1863 | 8 | 793 | 667 |

The deep conditions case copied zero populated map buckets before the change. Repeated branch walks accounted for most of the avoidable work there. Bucket cloning remains unchanged. Traversal order and filter pruning are tested to 12,000 levels for the two general area walks. The separate elimination routine remains recursive.

## Remaining optimization opportunities

- On Paint, visitNode and the prepass still account for 30% and 27% of sampled warm transformer CPU respectively. Measure the cost of each access classification before changing eligibility.
- For ff-uix, template processing accounts for 26% of sampled warm CPU. Investigate the cold mirror builder separately. Retain TypeScript's module resolution and watch invalidation unless a replacement shows a repeatable gain.
- For large conditional trees, profile the remaining hashing and branch intersections together. Their inclusive CPU shares overlap. Test any further pruning against early exits, logical assignments and asynchronous loops.

## Runtime and emit controls

| Phase | Tracking emit ms | Mixed ns | HTML create us | Stable us | Changed us | KiB | Paint create us | Stable us | Changed us | KiB |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| 26 | 33.58 | 412.46 | 98.777 | 0.065 | 1.563 | 194.15 | 10.896 | 0.059 | 0.084 | 17.46 |
| 27 | 26.21 | 411.4 | 100.499 | 0.062 | 1.523 | 193.98 | 11.804 | 0.09 | 0.066 | 17.46 |
| 28 | 23.65 | 402.29 | 104.078 | 0.057 | 1.449 | 194.05 | 13.034 | 0.087 | 0.085 | 17.46 |
| 29 | 23.71 | 413.57 | 96.508 | 0.058 | 1.588 | 194.03 | 10.929 | 0.095 | 0.066 | 17.46 |
| 30 | 24.6 | 407.93 | 102.49 | 0.057 | 1.59 | 193.95 | 13.121 | 0.108 | 0.08 | 17.46 |
| 31 | 31.11 | 390 | 108.87 | 0.077 | 1.529 | 194.19 | 10.677 | 0.051 | 0.075 | 17.46 |

Runtime timing and retained KiB are separate controls. No runtime implementation was changed.

## Reproduction

Run from the Lupos root with sibling declarations available. Each phase used the three benchmark commands. The final command illustrates the additional 128 and 384 site support for html, paint and mixed workloads.

```sh
npm run build-cli
npm run test:transformer
npm run test:compiler
npm run test:web -- --run
npm run benchmark:transformer
npm run benchmark:tracking
npm run benchmark:templates
npm run profile:transformer -- --case=lupos.paint
npm run benchmark:transformer -- --case=mixed-384
```

The full compiler suite passed 127 tests, including 10 new regression tests. The runtime suite passed 107 tests. All 37 workloads had the same emitted JavaScript length across the seven recorded versions. Only the fixtures received byte-for-byte comparisons.

The six phase runs each regenerated 57 JavaScript files. SHA-256 comparisons against the initial working tree found no differences. The local files in .compiler-profiles/phase-25.json through phase-31.json contain the full transformer timings.
