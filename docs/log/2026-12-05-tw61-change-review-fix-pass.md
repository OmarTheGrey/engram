---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW61
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/content-hash.ts
  - packages/core/src/plane/origins.ts
  - packages/core/src/oracle.ts
  - packages/core/test/unit/plane/noop-write-kind.test.ts
  - packages/core/test/property/content-kind.test.ts
  - "make test-one T=packages/core/test/unit/plane/noop-write-kind.test.ts"
  - "make test-invariants"
supersedes: none
---

**What.** The review fix pass of card TW61 closes all eight findings: the floor is the first speaker's kind (1), follows readable lineage (2), names no way round (3), ignores punctuation (4), reads less (5), runs in `make test-invariants` (6), names whose words they were (7), and is logged (8). The read side (`origins.ts`) follows.

**Why.** The independent review of the card.

**Result.** The new acceptance cases fail on the first pass and pass now. A rewrite cell in the perf suite is a follow-up.

Pilot-run code edited: `packages/core/src/plane/write.ts`, `packages/core/src/content-hash.ts`, `packages/core/src/plane/origins.ts`.

Registered bytes: on this branch over main `01f70437`, the 28 MANIFEST rows whose scripts reach `Plane.write` rerun by their scripts, every sha256 unchanged, the gate mutation audit (`842da604...`) and `h1-leakage` (`3cb0d7fe...`) among them; the L3, D2, D3 and B6 replays and `make bench BENCH=gatemem` made 0 new model calls. Nothing moved.

**Consequence.** None for the presets.
