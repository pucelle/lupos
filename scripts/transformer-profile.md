# Lupos transformer profile and optimization plan

Measured on 2026-12-18 with Node v24.12.0, TypeScript 6.0.2 and Intel(R) Core(TM) i7-4790K CPU @ 4.00GHz. This baseline includes phases 11–12 and 14–20. Production compiler code was unchanged during measurement.

**Start with observed method names.** On the Paint source tree, repeated method metadata queries accounted for 9.0% of warm transformer CPU samples and about 119 MiB of the 243 MiB allocated per emit. The next broad opportunity is the per-node work done even in files with few reactive accesses. For cold template compilation, investigate the secondary TypeScript program separately.

## 1. End-to-end and direct time

All times are milliseconds. Program creation and diagnostics are separate from emit. Cold is the first Lupos emit in a fresh process after those steps. Warm columns are independent medians of seven paired, alternating emits on the same checked Program. The range shows the smallest and largest direct measurements.

| Workload | Files | Nodes | Create | Raw check | Cold emit | Cold direct | Warm TS alone | Warm with Lupos | Warm direct | Direct range |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| fixtures | 57 | 16985 | 1619.8 | 915.3 | 2005.7 | 1723.3 | 47.6 | 310.3 | 221.9 | 193.3–236.7 |
| lupos.html | 59 | 19016 | 759.9 | 765.8 | 334.8 | 230.8 | 53.8 | 163.7 | 113.9 | 98.9–140.9 |
| lupos.paint | 175 | 85409 | 1130.3 | 1597.3 | 1676.1 | 1264.6 | 153.4 | 607.5 | 461.2 | 426.5–500.9 |
| ff-uix | 98 | 58421 | 1120.2 | 1583.7 | 2058.8 | 1763.6 | 128.5 | 693.5 | 516.4 | 479.0–684.6 |

The direct timer covers transformer setup and the source-file function. The difference between total emits also includes changes to downstream TypeScript processing and printing. Small negative residuals can arise from timing noise and cache order.

| Workload | Paired emit delta | Residual after direct time | Print original AST | Print transformed AST |
| --- | --- | --- | --- | --- |
| fixtures | 251.4 | 42.8 | 20.6 | 42.2 |
| lupos.html | 110.8 | -5.8 | 23.1 | 27.4 |
| lupos.paint | 459.5 | 0.0 | 80.1 | 81.1 |
| ff-uix | 574.3 | 57.6 | 60.0 | 83.6 |

The printer comparison uses standalone `ts.createPrinter()` on the two TypeScript trees. It isolates sensitivity to tree shape. It does not measure the exact JavaScript printer phase inside `program.emit()`.

All 33 synthetic inputs and both library projects passed ordinary semantic checking. Raw TypeScript diagnostics numbered 108 on the fixtures and 86 on ff-uix, including template-scoped names and imports used only in markup. These counts precede Lupos diagnostic handling. This harness measures JS emission to memory with declarations, incremental disk state and file writes disabled. It does not measure the entire CLI, watch rebuilds or a full application validation.

## 2. CPU and allocation profiles

V8 sampled the first emit and repeated warm emits separately at a requested 500 µs interval. Percentages below use samples with the transformer source-file function on the stack. CPU group rows overlap. For example, checking observed methods runs inside the tracking visitor. GC has no reliable source-file stack, so its percentage uses all warm samples.

| Group | fixtures | lupos.html | lupos.paint | ff-uix |
| --- | --- | --- | --- | --- |
| Warm samples inside Lupos | 1418 | 893 | 2872 | 902 |
| Cold mirror services | 57.0% | 0.0% | 0.0% | 50.5% |
| Tracking visitNode | 13.9% | 26.2% | 33.1% | 20.7% |
| Shared source prepass | 8.0% | 22.1% | 20.4% | 16.2% |
| Area classification | 7.5% | 10.9% | 11.1% | 11.0% |
| Observed method checks | 1.3% | 1.2% | 9.0% | 2.2% |
| Type formatting | 5.8% | 4.6% | 10.5% | 4.5% |
| Void return detection | 4.3% | 5.2% | 4.7% | 3.0% |
| Manual tracking detection | 2.3% | 4.3% | 4.2% | 2.7% |
| Session lookup | 2.1% | 3.4% | 3.4% | 3.3% |
| Interpolation output | 5.1% | 3.8% | 3.7% | 4.5% |
| Structural hashing | 6.6% | 2.1% | 2.2% | 5.3% |
| Capture optimizer | 3.3% | 3.1% | 2.1% | 3.1% |
| Template parsers and emitters | 28.9% | 0.0% | 0.0% | 20.3% |
| Mirror services | 2.3% | 0.0% | 0.0% | 2.4% |
| GC across whole emit | 2.5% | 1.6% | 0.9% | 2.8% |

The two library columns measure compilation of their own source trees. The HTML and Paint stress tests below exercise template compilation directly. The raw inspector files preserve the complete call graph. The JSON includes self samples, inclusive samples and the nearest Lupos caller for work in TypeScript and native helpers.

### Allocation versus retention

Heap sampling uses a 32 KiB interval. The allocation pass includes objects collected by minor and major GC. A separate live pass omits them and forces GC before stopping. Allocation per emit divides by the number of passes. The live column covers the whole batch. The final column is a separate before/after measurement of the entire process heap after forced GC.

| Workload | Emits | Estimated MiB/emit | Observed methods | VisitTree | Interpolation | Live sample KiB | Heap change MiB |
| --- | --- | --- | --- | --- | --- | --- | --- |
| fixtures | 4 | 61.0 | 2.9% | 10.5% | 8.5% | 750.4 | 0.55 |
| lupos.html | 3 | 29.0 | 3.8% | 26.2% | 11.5% | 238.5 | 0.29 |
| lupos.paint | 2 | 243.2 | 49.0% | 13.3% | 5.5% | 130.0 | 0.45 |
| ff-uix | 2 | 129.9 | 10.2% | 17.1% | 8.0% | 714.8 | 0.64 |

Six successive fresh fixture Programs produced post-GC live Program counts of **1, 2, 1, 1, 1, 1** using weak references. Heap use rose from 137.0 to 145.8 MiB between the first and last samples. Earlier Programs did not accumulate across this short test. This does not rule out longer-lived cache growth. The current transformer context still owns the most recent Program.

## 3. Scaling tests

Warm direct Lupos time in milliseconds. Each workload has its own Program and process. The condition test scales nesting depth, loop tests scale the number of two-level loops, and mixed templates contain the specified number of sites in each template language.

| Workload | 16 | 64 | 192 | 192 range |
| --- | --- | --- | --- | --- |
| plain | 7.0 | 16.8 | 21.2 | 18.1–33.5 |
| fields | 4.1 | 13.5 | 32.9 | 22.3–45.8 |
| repeated | 3.4 | 6.3 | 13.8 | 10.5–16.6 |
| chains | 4.6 | 22.7 | 32.5 | 26.0–54.1 |
| conditions | 4.7 | 10.7 | 46.4 | 40.7–65.3 |
| loops | 5.8 | 14.4 | 36.0 | 29.1–40.8 |
| methods | 4.9 | 18.3 | 19.7 | 15.0–30.9 |
| classes | 11.0 | 21.7 | 40.9 | 30.3–58.8 |
| html | 7.8 | 20.3 | 54.9 | 40.0–69.8 |
| paint | 9.4 | 20.5 | 51.5 | 42.2–101.2 |
| mixed | 12.1 | 33.9 | 144.6 | 104.6–186.3 |

- The 192-level conditional case spent 59.3% of sampled transformer CPU in optimization and 82.1% of sampled allocation there. The same optimizer accounted for 2.1–3.3% of CPU across the four real corpora. Compare depths and branch widths independently before redesigning it.
- With repeated property chains, structural hashing covered 29.7% of transformer CPU. The real corpus range was 2.1–6.6%.
- With 192 sites, mirror node resolution alone covered 15.4% of HTML, 21.3% of Paint and 29.6% of mixed template CPU. The current resolver filters and sorts mappings per query. At 768 mixed queries, only 192 reused the identical node. An index can also help the other 576.
- The mixed input grew from 33.9 ms to 144.6 ms as each language grew from 64 to 192 sites. This merits a scaling test with additional sizes. Three points with wide ranges cannot establish asymptotic complexity.

## 4. Operation counts

Counts are from a separate instrumented warm pass. Calls through exported methods are visible to the probes. Direct local calls, TypeScript internals and mirror checkers may bypass them. Repeated identities are potential reuse opportunities. Actual cache hits depend on the cache key and lifetime.

| Operation | fixtures | lupos.html | lupos.paint | ff-uix |
| --- | --- | --- | --- | --- |
| Areas | 2777 | 2241 | 10653 | 7343 |
| Captures | 985 | 6 | 66 | 870 |
| Exported edit requests | 1902 | 7 | 47 | 1468 |
| Session reads | 187865 | 157319 | 712638 | 522419 |
| Original checker type queries | 1750 | 627 | 4330 | 3132 |
| Original checker type formatting | 858 | 298 | 22786 | 2334 |
| Union expansion visits | 0 | 0 | 21270 | 1076 |
| Function return checks | 764 | 296 | 1516 | 978 |
| Mapped node queries | 419 | 0 | 0 | 862 |
| Raw hash requests | 1634 | 293 | 1004 | 2445 |
| Capture hash requests | 2165 | 16 | 117 | 2270 |

Paint's 21,270 union expansion visits, including recursion, involved only 126 distinct type objects. Of 22,786 calls to `typeToString`, 22,369 repeated a type identity. On the HTML stress case, 191 of 192 component member lookups repeated a class/name pair, and the warmed instrumented lookup itself took less than 1% of the pass. Preserve the existing cache.

## 5. Optimization plan

The percentages above quantify the cost of the affected paths. Only part of that cost can be removed. The following are experiments in priority order. Keep the normal compiler free of profiling hooks.

### Phase 26. Cache observed method metadata · low to medium risk

- In [access.ts](../cli/transformer/src/lupos-ts-module/helper/access.ts#L411), cache read and write method names per class declaration, including negative results. Scope the cache to the current helper and Program. Include all declaring ancestors, preserving the current search semantics.
- In [types.ts](../cli/transformer/src/lupos-ts-module/helper/types.ts#L355), use string literal values directly for method names. Check escaped strings and quoted names. Avoid changing unrelated callers of the shared helper.
- Validate inherited methods, unions, overloaded methods, absent metadata, read/write separation and changed declarations after watch rebuilds. Compare per-emit allocation and query counts on Paint and ff-uix. A useful first target is to remove most of the 21,144 repeated expansion visits.

### Phase 27. Narrow the tracking visitor · medium risk

- In [area-tree.ts](../cli/transformer/src/lupos/tracking/area-tree.ts#L123), split classification by syntax kind and parent kind. Always apply explicitly specified additional area types. Account for range boundaries and optional chains.
- In [area.ts](../cli/transformer/src/lupos/tracking/area.ts#L115), avoid assignment, collection and call checks on unrelated syntax kinds. Reuse resolved declarations between element read and write checks. Retain custom tracking, destructuring, logical assignments and existing flow handling.
- The HTML source tree created 2,241 areas and called capture six times. Measure whether lazy group allocation helps after narrowing classification. Empty areas can still be needed for scope, suspension and movement.
- Prototype enter/leave tracking hooks if the remaining closure cost is significant. Existing generic and kind-specific visitor ordering must remain stable.

### Phase 28. Reduce prepass and function analysis work · medium risk

- Measure [VisitTree](../cli/transformer/src/core/visit-tree.ts) and declaration scope indexing independently. Try a compact preorder/end layout and lazy child lists. Preserve raw node identity, traversal order and containment. The prepass accounts for 16–22% of warm CPU on the three sibling projects.
- In [area-state.ts](../cli/transformer/src/lupos/tracking/area-state.ts#L134), avoid formatting common return types. Detect unambiguous void via TypeScript flags. Preserve existing behavior for Promise, aliases, unions, async generators and inferred signatures with a conservative fallback.
- Prototype recording manual tracking calls during the prepass. Keep function boundaries and the difference between bare identifiers and qualified names. Benchmark against the current early-exit scan.
- Reduce repeated session state lookup within tight loops. Even 712,638 reads on Paint accounted for about 3.4% of sampled CPU. Keep per-file isolation.

### Phase 29. Improve template mapping and cold startup · medium to high risk

- In [resolveNode](../cli/transformer/src/mirror-provider/semantic-service.ts#L205), memoize positive and negative node mappings per semantic context, then index equal-length copied spans by source position. Preserve the narrowest matching span, exact node kind, fallback order and the checker paired with each node.
- Recheck HTML, Paint and mixed templates at 64, 128, 192 and 384 sites. Also verify template locals, nested loops, diagnostic spans and changed files.
- Investigate [mirror program creation](../cli/transformer/src/mirror-provider/mirror-program.ts#L50) independently. The cold mirror share includes builder creation, file resolution, mapping and checker work. Trace host lookups and document construction before changing the host. Evaluate reusing known module resolutions and skipping mirror initialization only for provably unnecessary queries. Preserve watch invalidation for new files, failed resolutions and changing imports.
- If first builds of UI applications are the main goal, run this phase alongside phase 26. A faster warm lookup alone cannot remove the cold builder cost.

### Phase 30. Skip unnecessary interpolation work · medium risk

Try a file-level bypass in [interpolator.ts](../cli/transformer/src/core/interpolator.ts#L347) once all deferred registrations have completed. Then evaluate ancestor marking for sparse edits. The HTML and Paint projects issued just 7 and 47 exported edit requests. Edited subtrees must preserve replacement ordering and late callback registrations. Compare against dense template files, where ancestor marking can cost more than it saves.

### Phase 31. Target exceptional tracking shapes · higher complexity

- Optimize structural hashing in [hashing.ts](../cli/transformer/src/core/hashing.ts#L108) for common chains, keeping scope-dependent keys and declaration dependencies. Test shadowed names, optional paths, synthetic expressions and computed access.
- Profile [recursive elimination](../cli/transformer/src/lupos/tracking/capturer-operator.ts#L110) by depth, map copies and empty branch count. Consider iterative child-first and self-first walks if deep-tree costs persist. Preserve suspension barriers, writes on early exits and receiver identity guards.
- Defer broader component caches and optimizer rewrites until new data shows a real-project benefit.

### Acceptance checks

Change one mechanism at a time. Repeat the baseline and candidate in alternating fresh processes, increasing sample counts when the difference is near the observed range. Compare both direct transformer and whole emit time. Record allocation and live heap separately. Keep all generated fixture bytes unchanged for behavior-preserving work. Run the compiler and runtime tests, including mirror and watch coverage, before accepting a change.

## 6. Reproduction

Run from the Lupos root with dependencies installed and the local Lupos web, HTML and Paint declarations built. The full suite expects sibling checkouts of lupos.html, lupos.paint and ff-uix. A single synthetic tracking case works without application checkouts.

```sh
npm run build-cli
npm run benchmark:transformer
npm run profile:transformer
npm run profile:transformer -- --summarize
npm run profile:transformer -- --stages
npm run profile:transformer -- --stages --retention --case=fixtures
npm run test:transformer
```

For a targeted run use `--case=fields-192`, `--case=mixed-192`, or any workload in the tables. Synthetic case names combine the workload and size. Profiling supports `--cpu`, `--heap`, `--stages` and the optional `--retention` experiment. The default collects the first three modes for the four corpora and the largest synthetic sizes. Benchmarking covers all 37 workloads.

Results are local under `.compiler-profiles/`, covered by the existing Git ignore rule. The benchmark JSON includes individual timing pairs. The profile JSON includes rankings and stage counters. The summary command reclassifies the last full run from its saved stacks. Use the latest stage-only report for additional counters. Inspect the individual CPU and heap profiles in DevTools. Targeted profiles use a separate filename prefix. Repeating a run replaces that run's files, so preserve the baseline before testing a candidate.

### Validation for this baseline

The CLI build and transformer tests completed successfully. All 57 JavaScript fixture hashes matched the pre-profile snapshot. All 37 benchmark rows contained seven timing pairs. CPU and heap totals and stage file counts were checked across 15 profile suites. No changes were made to the production transformer or generated fixture contents.
