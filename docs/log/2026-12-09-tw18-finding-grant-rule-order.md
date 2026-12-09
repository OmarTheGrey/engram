---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/answer-hold.test.ts
  - packages/core/src/plane/write.ts
supersedes: none
---

**What.** The card says a held item is refused a grant under `engram/grant/held-untrusted`. On the code, a grant on a held answer is refused first by `engram/write/grant` (model content, ADR 0004 D4) or, for the owner's edit, a `user` candidate, by card TW3's `engram/grant/candidate`; the held-untrusted rule stands behind both and is never reached while the answer waits.

**Why.** The gates are asked in that order.

**Result.** The test asserts `engram/grant/candidate` on the edited version and that `heldUntrusted` reports `model` for its id, so a grant stays refused for good.

**Consequence.** None: ungrantable either way.
