---
date: 2026-12-13
author: claude-agent
type: decision
card: PC11
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/scripts/claims_ledger.py
  - research/configs/claims.json
  - research/tests/test_claims_ledger.py
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
supersedes: none
---

**What.** The claims ledger gains a sixth tier, registered test at one seed, between shown on scripted models and shown at pilot size.

**Why.** The review: a registered test run at one seed does not reach a registered test at registered size, and the ledger's tiers are enforced in code, so the tier is code with its test, not wording alone.

**Result.** `_TIERS` holds it; a behavioural claim at it needs a MANIFEST row whose register status is that name, which none has, so no claim reaches it until a card adds the status with its row. ADR 0054's amendment states the tier and its meaning.

**Consequence.** Cards PC5 and PC7 add the status when they commit H1's and H2's rows.
