# Lupos benchmarks and profiling

Run these commands from the Lupos repository root in PowerShell with dependencies installed.
For a quick check after changing the transformer, build the CLI and run one synthetic workload.

```powershell
npm.cmd run build-cli
npm.cmd run benchmark:transformer -- --case=fields-192
```

For the full suite, build Lupos with `npm.cmd run build`. Keep sibling checkouts of
`lupos.html`, `lupos.paint` and `ff-uix` alongside Lupos. Build the HTML and Paint
packages so their declarations and runtime modules are current.

## Script overview

| Script | Purpose |
| --- | --- |
| [benchmark-transformer.mjs](benchmark-transformer.mjs) | Compare plain TypeScript emit with Lupos on the same program. |
| [benchmark-watch.mjs](benchmark-watch.mjs) | Measure WoW watch edits and check for retained programs, diagnostics and deleted sources. |
| [benchmark-phases.mjs](benchmark-phases.mjs) | Compare two compiled transformers on a specific operation. |
| [benchmark-receivers.mjs](benchmark-receivers.mjs) | Compare tracking of annotated methods, including keyed reads and declaration files. |
| [benchmark-tracking.mjs](benchmark-tracking.mjs) | Measure tracking operations in nanoseconds and a tracking-heavy emit in milliseconds. |
| [benchmark-templates.mjs](benchmark-templates.mjs) | Measure HTML and Paint template creation, stable and changed updates, and retained heap per instance. |
| [profile-transformer.mjs](profile-transformer.mjs) | Collect CPU, allocation, stage and retention data. |
| [transformer-workloads.mjs](transformer-workloads.mjs) | Define workloads, prepare programs and collect JavaScript output in memory. |
| [transformer-instrumentation.mjs](transformer-instrumentation.mjs) | Collect operation counts for the profiler's stage measurements. |
| [delete-tsbuildinfo.cjs](delete-tsbuildinfo.cjs) | Clear the fixture build cache after `test:transformer`. |

## Running benchmarks

```powershell
npm.cmd run benchmark:transformer
npm.cmd run benchmark:transformer -- --case=lupos.paint
npm.cmd run benchmark:transformer -- --case=receivers-keyed-192
npm.cmd run benchmark:tracking
npm.cmd run benchmark:templates
```

The transformer benchmark and profiler accept one `--case` per invocation.
Choose a project (`fixtures`, `lupos.html`, `lupos.paint` or `ff-uix`) or a synthetic
workload such as `chains-192` or `mixed-384`. See [the workload definitions](transformer-workloads.mjs)
for supported sizes. Omitting `--case` runs all default benchmark cases or, for profiling,
the projects and synthetic cases ending in `-192`.

The transformer benchmark records program creation and semantic checking separately.
It measures the first transformed emit, then alternates plain and transformed emits
over seven warm pairs. Read `warm.directMs` for time inside Lupos, `warm.luposMs` for
the full transformed emit and `warm.deltaMs` for the difference from plain TypeScript.
The full emit includes TypeScript lowering and printing.

The tracking benchmark reads the compiled `tests/out/lupos/tracking/execution.js` fixture.
Refresh it with `test:transformer` if the fixture changed. The template benchmark uses
Happy DOM and measures creation and updates before insertion into a document or scene.

## Watch performance and memory regressions

Run the following from the Lupos root with a built WoW checkout and its dependencies.
The command builds the CLI and runs two isolated Node processes with `luc -e -s -w`.
Both read the real project. Edits, watch events and compiler writes stay in memory.
The default project is `../../misttrek/wow`. Use `--project` for another WoW checkout.

```powershell
npm.cmd run benchmark:watch
npm.cmd run benchmark:watch -- --watch-memory
npm.cmd run benchmark:watch -- --profile
npm.cmd run benchmark:watch -- --watch-memory --compare .compiler-profiles/watch-wow.json
npm.cmd run benchmark:watch -- --edits=4 --project=../../misttrek/wow
```

Use `--watch-memory` to exercise the same opt-in heap growth setting as
`luc -e -s -w --watch-memory` in both workers. Compare peak RSS in the timing
run and retained heap in the separate retention run. The timing summary also records
P95 latency, major and minor GC counts, and the change in V8 old-space usage from
startup to the last ordinary edit. Individual old-space samples can fall after GC.

Use `--profile` for a third isolated worker. It counts realpath requests and cache
hits per build, and samples allocations including collected objects on edit four
and the public-field addition. Allocation estimates include short-lived objects,
so they can exceed the live heap. Inspector overhead affects this worker's timing.
Each profile sample also records scheduled JS files, declaration-only files and
fresh mirror checks. Subtract `reusedDeclarations` from `declarationsOnly` to
see how many indirect declarations still need emitting. `privateTemplateImports`
lists direct imports used only as static tags in private methods. A single edge
is insufficient for reuse. Both builders must confirm stable signatures for all
branches leading to indirect consumers. Direct importers still get checked and
emitted. Missing, modified or metadata-stale declarations are regenerated.

Use `--compare` with a saved report from the same checkout to verify all eight
output hashes. The command reads the previous report before writing the new one.
Copy it to a separate path first to keep both sets of measurements.

The default workload increments the first `itemId: number = 0` field in
`src/components/fishing.ts` 80 times per process. The timing run uses normal V8
collection. It also adds an unreferenced module, edits it and changes the component's
public shape. Timings exclude watch debounce, disk writes, assertions and output hashes.
The first four edits preserve the short workload used in earlier benchmarks.

The retention run adds six declaration-only revisions, performs the field edits,
then creates and deletes eight files with a known template error. It also adds the
public field and restores the original source before comparing output. It yields to the
event loop and forces two collections after each revision. It checks weak references,
deferred mirror release, diagnostic cleanup, transformer state and emitted output.
Runs of at least 30 edits also fail when the median retained heap for the last ten
edits exceeds the median for edits 11–20 by more than 16 MiB. This budget allows
some V8 warmup. The four-edit smoke run skips only the heap growth check.

Read `.compiler-profiles/watch-wow.json` for each revision. Compare `timing.summary.warmMedianMs`
across runs on the same machine. The retention samples record heap before collection
in `heapMiB` and after collection in `retainedMiB`. RSS includes unused memory held
by the runtime. Only the retention worker explicitly requests collection.

## Comparing transformer builds

Build the reference revision first. Save a fresh copy of its compiled transformer under
the ignored `.compiler-profiles/` directory. Copy the CLI package metadata alongside
the output to preserve CommonJS module loading.

```powershell
npm.cmd run build-cli
$baseline = ".compiler-profiles/baseline-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
New-Item -ItemType Directory -Path $baseline | Out-Null
Copy-Item -LiteralPath cli/package.json -Destination $baseline
Copy-Item -LiteralPath cli/transformer/out -Destination "$baseline/out" -Recurse
```

After making the change, rebuild the CLI in the same shell. Run both load orders to
check whether a result depends on which compiler loads first.

```powershell
npm.cmd run build-cli
$before = "$baseline/out"
$after = 'cli/transformer/out'
node scripts/benchmark-phases.mjs $before $after warm fixtures lupos.paint
node scripts/benchmark-phases.mjs $after $before warm fixtures lupos.paint
node scripts/benchmark-receivers.mjs "$before/index.js" receivers-mixed-192 receivers-keyed-192
```

Both comparisons check a digest of emitted JavaScript filenames and contents and stop
on a mismatch. The receiver script accepts a baseline **entry file** and uses the
current transformer as the candidate. With no arguments it compares the current build
against itself. The general comparison takes two **directories**, a mode and optional
workload names. Both scripts print one JSON record per workload.

| Mode | Timed operation |
| --- | --- |
| `warm` | Transform prepared source files without printing. |
| `cold` | Measure direct transformer time during the first emit in a fresh process. Process startup and program preparation are excluded. |
| `mirror` | Create a mirror service and request a context for every file. |
| `documents` | Build mirror documents from existing source trees. |
| `diagnostics` | Request semantic diagnostics after context initialization. |
| `watch` | Obtain the updated mirror service and context after a single-file edit and program rebuild. |

The paired median `delta` is the second build's time minus the first build's time,
in milliseconds. A negative value favors the second build. Reverse the sign when
comparing results from the reversed command. Mirror runs reuse source trees and may
benefit from warm syntax caches.

- `LUPOS_ROUNDS` sets the number of pairs, with a minimum of two. The general comparison
  defaults to eight. The receiver script defaults to twelve and reduces the count for multi-file projects.
- `LUPOS_CONTROL=1` adds a same-build comparison of the second build in the general benchmark.
- `LUPOS_STAGE` isolates a method in the general benchmark, for example
  `lupos/tracking/capturer:TrackingCapturer:checkReferences` in `warm` mode.
  Instrumentation adds overhead. The `cold` and `watch` modes bypass it.

Set options in PowerShell with `$env:LUPOS_ROUNDS = '24'` and clear them after the
experiment with `Remove-Item Env:LUPOS_ROUNDS`. Use the same syntax for the other options.

## Profiling

```powershell
npm.cmd run profile:transformer -- --cpu --heap --case=lupos.paint
npm.cmd run profile:transformer -- --stages --case=ff-uix
npm.cmd run profile:transformer -- --retention --case=fixtures
npm.cmd run profile:transformer
npm.cmd run profile:transformer -- --summarize
```

The default profile collects CPU, heap and stage data. Request retention separately.
The benchmark and profiler write JSON reports under `.compiler-profiles/`. Repeating
a run can overwrite its files. Save a copy before collecting another baseline.
The `--summarize` command reads the last full `profile.json` and its saved profiles
and writes `summary.json`.

- **CPU** — Open the cold and warm `.cpuprofile` files in DevTools. Inclusive samples
  overlap when one measured function calls another.
- **Heap** — Compare sampled allocations with live samples and post-GC heap usage.
  A reduction in allocated bytes can coexist with an increase in retained memory.
- **Stages** — Use operation counts to locate repeated work. Confirm timing changes
  with an uninstrumented benchmark.
- **Retention** — Check heap use and how many previous TypeScript programs survive
  collection across successive revisions.

## Optimization guidelines

Change one mechanism at a time. Check the affected synthetic case and at least one
real project. Repeat close results with more pairs, reversed load order and a
same-build control. If the gain disappears, report the result as inconclusive.

Previous comparisons give several reasons to test alternatives carefully.

- Lazy indexing and compact interval representations produced mixed results across
  projects. Measure both prepass work and subsequent lookups.
- Direct prepass calls saved time in isolation. Filtering callbacks by syntax kind
  preserved registration order and let individual passes skip unrelated nodes.
- Loop indexing changes and array-based visitor dispatch failed to produce repeatable
  gains. Check traversal semantics as well as speed, especially for optional calls.
- Keep type-dependent caches scoped to the TypeScript program. Check inherited methods,
  declaration files and keyed access. Exercise watch updates after changing mirror
  caches or source reuse, including projects with duplicate packages.

## Correctness checks

Record existing changes under `tests/out` before regenerating fixtures. For a
behavior-preserving optimization, compare every generated file with the pre-run
snapshot, including untracked fixtures. On a clean checkout, use the following checks.

```powershell
git status --short -- tests/out
npm.cmd run build
npm.cmd run test:transformer
git diff --exit-code -- tests/out
git status --short -- tests/out
npm.cmd run test:compiler
npm.cmd run test:web -- --run
```

A successful fixture compilation can still change output. Review new files in
`git status` as well as the diff. The comparison scripts check JavaScript equality
only. Run the compiler tests for diagnostics, mirror updates and watch behavior,
and the web tests for runtime behavior.
