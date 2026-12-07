---
date: 2026-12-07
author: claude-agent
type: change
card: TW25
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/ingest.test.ts
  - packages/runner/test/extract.test.ts
  - packages/twin-agpl/test/index.test.ts
supersedes: none
---

**What.** The review found seven issues; all are fixed. Deduplication keeps the person's `import` over a `model` guess and checks memories already in the log. The Honcho tag escapes its peer and time attributes. The latest time is found by instant, not by string. A keyed candidate whose slot already holds its value is counted as `unchanged`. A link to a memory the request never showed is set apart. AGENTS.md now lists the extraction config among those refused under `ENGRAM_RUNNER=durable`.

**Why.** A guess could drop the person's own words. An author id could forge a tag attribute.

**Result.** The extraction, core ingest and AGPL package tests pass. The fixture replay still makes 0 new calls. Pilot-run code edited: `packages/runner/scripts/run.ts`, `packages/runner/src/index.ts`, `packages/core/src/ingest.ts`. Registered bytes: every other `RUNNER_FIXTURES` config replays with 0 new calls, `make bench BENCH=gatemem` too, and no fixture or result changed; none moved.

**Consequence.** None beyond the fixes.
