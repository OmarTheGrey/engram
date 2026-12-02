---
date: 2026-12-02
author: claude-agent
type: change
card: E9.9b
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/invariants.test.ts
  - packages/core/src/oracle.ts
  - make test-invariants
supersedes: none
---

**What.** Review finding E99B-3: invariant 2 gains a fourth promotion run, the screen run's cases under `content_guards: { pii: "review" }`, the source's text a Luhn-valid card number wherever a screen case held the ignore-previous instruction, 250 cases under its own seed ("..., guard holds").

**Why.** Dropping `guardHeld` from `evaluatePromotion`'s live-grant check passed invariant 2: no run drew a guard hold, so the oracle's `guardOutcome` half of `promotionPermitted` was never judged.

**Result.** The run sees 6 owners refused a guard-held item with a live grant, 7 acceptances of guard-held items and 1 release by a non-owner, and requires each above zero. With `guardHeld` dropped it fails after 107 cases, shrunk to an owner accepting "4111111111111111 alpha" granted to person:b. The earlier runs' draws are byte for byte as before: their text stays "alpha", their seeds and counts unchanged.

**Consequence.** Additions to a lead-owned file; a second reviewer reads them.
