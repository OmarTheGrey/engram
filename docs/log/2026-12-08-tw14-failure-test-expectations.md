---
date: 2026-12-08
author: claude-orchestrator
type: failure
card: TW14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/plane/disclosures.test.ts
  - packages/server/test/leakage.test.ts
  - packages/view/test/disclosures.test.ts
supersedes: none
---

**What.** Three tests written first were wrong, not the code: the rule's unit case passed every item's owner as Dana, Kim's included; the leak suite's owner check expected only the granted canary, though the control's ask is given Dana's team canary by membership, as decided; and the view's headline test expected "1 of your item".

**Why.** Each expectation contradicted a decision the card had already made (an owner is per item; an ask is shown whole) or plain English.

**Result.** The owner lookup names Kim's note as Kim's; the leak check separates read items from ask items; the view says "1 of your items". No implementation changed for them.

**Consequence.** None.
