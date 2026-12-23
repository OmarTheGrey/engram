---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/counterexamples/rollup-leaf.test.ts
  - packages/core/src/plane/read-reason.ts
supersedes: none
---

**What.** GV18 put a per-event chain leaf in a field a reader is shown; two earlier reviews missed it, the third found it by brute force.

**Why.** The stub's form was chosen for the verifier (the leaf read back from the stub) and judged only against the chain property. No one asked what the stub's new text tells the read's own maker, and GV31's property never rolls a read up, so the served pairs could not see it.

**Result.** Fixed in core: `shownStubReason` in `log/chain.ts`, applied by `shownReadReason`, which every surface already uses for a read; the stored stub and the chain are unchanged. Two regression tests (core, and a served pair on both backends with and without the option) fail without the fix.

**Consequence.** Any new text in a stored field a reader is shown is checked as a disclosure, against a pair of logs, before it lands.
