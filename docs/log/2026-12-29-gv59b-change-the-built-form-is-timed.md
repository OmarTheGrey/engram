---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/perf/src/run/processes.ts
  - packages/perf/src/run/profile.ts
  - packages/perf/test/harness.test.ts
supersedes: none
---

**What.** After a rebase over part c the speed harness starts `engram` by its launcher, as a new hook or server entry does, so what it times is the built form of ADR 0075.

**Why.** Part c merged while the baseline's review was answered. The baseline is of the product before it and stands.

**Result.** The names of a minified file say nothing, so a profile's functions are put back to their source by the build's own maps, and the causes are read as before. A samples file says whether the built form was current, and a run with another form is refused over it.

**Consequence.** Parts d to f are held to the baseline by the command a person runs.
