---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/run/lock.ts
  - packages/perf/src/run/samples.ts
  - packages/perf/src/run/harness.ts
  - packages/perf/test/stats.test.ts
supersedes: none
---

**What.** Three things a run of the speed harness took on trust, found by the review of the baseline.

**Why.** Nothing stopped a second run over the same worlds, which each puts back while the other times. `OUT=` naming any file of one line overwrote it. The digest that refuses changed code left out the presets, the built console, the probe and the versions of the dependencies.

**Result.** The work folder has a lock, and a run that died does not keep it. A file with no header of the harness's is left as it is, with an error. New samples carry the four digests, and a later run that differs in one is refused by name. The committed samples stand without them: no preset, page or lockfile changed while they were taken.

**Consequence.** The frozen products' entries are added under all of them.
