---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: distill
hypothesis: none
evidence:
  - docs/decisions/0053-approval-queue-as-a-projection.md
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
  - docs/log/2026-11-28-d5-decision-release.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0053 gains an amendment (AM4) naming ADR 0049 decision 2 and ADR 0026's "one place only": card D5's owner release of a procedure's safety-scan hold, in the owner's own person scope, is a second place where the owner stands for ADR 0026's reviewer.

**Why.** Pair M6: ADR 0053 decision 7 names card D5's release, which no ADR recorded, against ADR 0049's exclusion of procedures.

**Result.** ADR 0049 decision 2 holds: the release happens in the call that presents the replay ADR 0046 requires, so it never replaces the replay (`ownRelease`, `packages/core/src/lint/procedural.ts`).

**Consequence.** Card D5's rule, decided under the delegation, now has an ADR line; the lead may overturn it.
