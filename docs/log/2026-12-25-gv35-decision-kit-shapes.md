---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/kit/src/index.ts
  - packages/ai-sdk/src/index.ts
supersedes: none
---

**What.** `createKit` and `engramMemory` are overloaded: built with `guard`, a `GuardedKit` whose recalls answer `DeadlineRecall`; without it, today's types. A guard's own stage times stay unserved (card GV1's fix pass), so the recall's timing is the deadline sent and `elapsed_ms` on an injectable `clock`. The middleware adds `complete` and `cut` to `providerOptions.engram` only for a guard. A retriever without `guard` still guards, without a deadline. Per-call options take the kit's deadline. Kit `explain` and `check` (card GV50's proposal 17).

**Why.** "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me" (the lead, 2026-12-03). Existing callers keep their types; candidates go only through `POST /guard`.

**Result.** The kit's and the middleware's tests cover each shape.

**Consequence.** GV40's nullable decision id now reaches callers only with a deadline.
