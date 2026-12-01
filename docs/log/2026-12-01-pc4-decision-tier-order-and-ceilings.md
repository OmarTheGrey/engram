---
date: 2026-12-01
author: claude-agent
type: decision
card: PC4
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/claims.json
  - research/scripts/claims_ledger.py
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
supersedes: none
---

**What.** The tiers keep ADR 0054's order, so shown at pilot size ranks below shown on scripted models; each register status has a ceiling, pilot at shown at pilot size and every other status at measured model-free, and a proof-of-concept row backs a proof only when the config's `proofs` names it.

**Why.** The card bounds a claim by the weakest status among its rows, but statuses and tiers differ in kind. A ceiling of proved for proof of concept would let any of its ten rows back a proof (review PC4-1), so the one proof, the Cedar row, is named with what makes it one.

**Result.** Where the tier was in doubt the lower was taken: the cost estimates, erasure residue, quote grounding, the NLI tier and drift read cassettes, so they are scripted.

**Consequence.** A future status needs a ceiling, and a future proof a name in `proofs`.
