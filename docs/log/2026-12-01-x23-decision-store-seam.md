---
date: 2026-12-01
author: claude-agent
type: decision
card: X23
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - packages/runner/src/run.ts
  - packages/runner/src/gatemem-probe.ts
supersedes: none
---

**What.** `RunnerOptions` and `ProbeSpec` take an optional `openStore`, used in place of the default `stores.ts` opener when set. The check's test plants its stores there. No command sets it.

**Why.** The card's file list names neither `run.ts` nor `gatemem-probe.ts`, but runConfig opens each session's store by name and had no seam. The alternatives were worse. Registering a planted store in `STORES` would let a config name it. Rewriting the check's own session loop would compare something other than the runner a real run uses.

**Result.** Unset, the probe calls `openStore` exactly as before, so no registered config, cassette or row can move. `make test-one` on b3.test.ts and run.test.ts passes.

**Consequence.** If the seam were misused, a run could open a store its config does not name. Only the runner's tests pass it.
