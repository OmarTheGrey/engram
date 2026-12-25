---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/kit/src/index.ts
  - packages/ai-sdk/src/index.ts
  - packages/pi-extension/src/extension.ts
  - packages/pi-package/profiles/session.json
  - packages/core/src/simulate.ts
  - packages/kit/test/kit.test.ts
  - packages/ai-sdk/test/middleware.test.ts
  - packages/pi-extension/test/plane.test.ts
  - packages/pi-package/test/unit/guard.test.ts
supersedes: none
---

**What.** Card GV35. The kit's `guard` option makes every `recall(text)` a `POST /guard` with a deadline, carrying the decision id, `complete`, `cut` and `elapsed_ms`; a lock cut is an undecided, empty recall. The AI SDK middleware and recall tool guard through it, with a `retriever` for candidates. Pi's recall before each prompt calls `Plane.guard` under the extension's `guard`; the Govern profile sets it at 50 ms. The workload gains a guard step; `memory_guard` records it. Kit `explain` and `check`.

**Why.** ADR 0073 decision 17: a tool runs only when the model asks.

**Result.** No policy option, no schema change; absent from every runner config. Pilot-run code edited: packages/pi-extension/src/extension.ts, packages/core/src/plane/simulate.ts. Registered bytes: the unguarded pi session pinned before the change; nineteen fixture replays and the GateMem bench, each exit 0, no cassette miss, no new call.

**Consequence.** The Knowledge dogfood takes the guard's path (ADR 0073 decision 28; docs/dogfood.md).
