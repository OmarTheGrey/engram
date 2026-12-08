---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW16
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/profile.ts
  - packages/core/test/unit/plane/ask-owner.test.ts
supersedes: none
---

**What.** The owner's twin profile (card TW6) listed a question asked of her among `waiting`, the held candidates of her own scope she may accept or refuse (ADR 0049).

**Why.** A question is a held candidate in her scope owned by her, which is exactly what `waiting` selects; but it is answered or declined in the approval queue, and the promotion gate refuses to accept it.

**Result.** `readTwinProfile` leaves out an item that carries the ask's mark (`mayBeAsk`, no log read); a case of `ask-owner.test.ts` fails without the filter and passes with it. A profile with no question is unchanged.

**Consequence.** The inspector's and the terminal's profile list no question as waiting.
