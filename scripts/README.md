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
