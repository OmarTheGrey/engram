---
date: 2026-12-08
author: claude-orchestrator
type: change
card: TW46
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/temporal.ts
  - packages/core/test/unit/twin/temporal.test.ts
  - docs/absorbed.md
supersedes: none
---

**What.** The fix pass on the review of card TW46's pull request closed seven findings: Graphiti's dedup unit tests ported; NFKC and typographic apostrophes in both name forms, Arabic vowel marks left out of the fuzzy form; no close for a restated value; a refusal reason that no longer claims a moved start; one SHAKE256 digest per shingle; an optional `self_id` and ids indexed once; the card's status line.

**Why.** Each was a wrong or missing answer the review showed by probe, or a gap against the card's step 1.

**Result.** `make test-one T=packages/core/test/unit/twin/temporal.test.ts` passes 46 of 46; the signature test is re-pinned (seed `tw46-minhash-v2`). `sameSlot` is now exported from `slots.ts` and reused.

**Consequence.** Pilot-run code edited: packages/core/src/twin/temporal.ts and one export in packages/core/src/twin/slots.ts; neither is on any pilot path. Registered bytes: none move, since no registered path calls these helpers.
