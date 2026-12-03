---
date: 2026-12-03
author: claude-agent
type: change
card: RN2
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/src/durable/run.ts
  - packages/runner/src/run.ts
  - packages/runner/scripts/run.ts
  - packages/runner/test/durable.test.ts
  - docs/deps.md
supersedes: none
---

**What.** Card RN2's review fix pass: findings RN2-1 to RN2-7, each fixed with a test that fails without it.

**Why.** The review of 2026-12-03 found the reopen gap (RN2-1), no test that could fail on the width (RN2-2) or on a failing session (RN2-3), a miscount, a suite refused only after its first members ran, stale checkpoints after a default resume, and four inaccurate lines.

**Result.** RN2-2: concurrency observed through `openStore`, two at once at width 2, one with sixteen planted tasks at width 1; RN2-3: a cassette miss fails with the default runner's error and rows, a resume reruns it; RN2-4: a reopened session counts as run; RN2-5: suite members checked before any runs; RN2-6: the default runner drops `durable/`; RN2-7: chord's lock line, the card's files, AGENTS.md's MERGE line. Mutants killed. `durable.test.ts`: 21 passed.

**Consequence.** The ADR's number and its index row are the orchestrator's at merge.
