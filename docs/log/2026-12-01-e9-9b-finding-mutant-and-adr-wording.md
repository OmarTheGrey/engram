---
date: 2026-12-01
author: claude-agent
type: finding
card: E9.9b
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - fixtures/mutants/
  - research/results/h1-gate-mutation-audit.json
  - docs/decisions/0049-owner-accepts-in-own-person-scope.md
supersedes: none
---

**What.** Two things are left for the orchestrator: card X16's audit has no frozen mutant for the held-with-grants rule, and ADR 0049's amendment of 2026-12-01 still says "The code does not do this yet".

**Why.** A new mutant moves the audit's MANIFEST row, which this card may not move; the card's files leave the ADR out and say it needs no further amendment.

**Result.** The rule is pinned without a mutant: twelve unit cases and invariant 2's screen run each fail when `screened` is dropped (the change and decision entries of this card). The ADR's sentence is now stale, though its rule is the code's.

**Consequence.** A mutant dropping `screened` from `evaluatePromotion`'s live-grant check, killed by invariant 2, fits the next audit rerun; the stale sentence fits card ADRC's next consistency pass.
