---
date: 2026-12-01
author: claude-agent
type: change
card: E9.9b
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/promotion.ts
  - packages/core/test/unit/plane/owner-accepts.test.ts
  - "make test-one T=packages/core/test/unit/plane/owner-accepts.test.ts"
supersedes: none
---

**What.** An owner's acceptance in their own person scope of an item the injection screen held, while it carries a live grant, is refused under `engram/promote/reviewer`, as a guard-held one is; card ADRC's finding F1 is closed.

**Why.** ADR 0049's amendment of 2026-12-01: the screen reads `tool` and `document` content, which may carry grants, and its ignore-previous rule reads every kind, so a release would reach the grantees with nobody but the owner looking.

**Result.** `evaluatePromotion` reads `screened` beside `guardHeld`; the reason names the live grants and "the injection screen held it (engram/write/injection-screen)". Twelve new cases (tool, document, user): the owner refused, Lee releasing, an expired grant or none accepted; 30 of 30 pass. Grants are judged at the acceptance's time, as the guard check does. Dropping `screened` fails the three refusal cases.

**Consequence.** ADR 0049 needs no further amendment; its backlog row is done.
