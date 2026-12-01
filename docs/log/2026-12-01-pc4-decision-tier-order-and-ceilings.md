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

**What.** The tiers keep ADR 0054's order, so shown at pilot size ranks below shown on scripted models, and each register status has a ceiling: proof of concept up to proved or model-checked, pilot up to shown at pilot size, every other status up to measured model-free.

**Why.** The card bounds a claim by the weakest status among its rows, but statuses and tiers differ in kind, so each status gets a ceiling and each evidence item its own tier. A pilot decides nothing, so it backs nothing above its tier. The Cedar proof is a proof of concept row, so that status keeps the top ceiling.

**Result.** Where the strict tier was in doubt the lower was taken: erasure residue, quote grounding, the NLI tier and drift read cassettes, so they are shown on scripted models.

**Consequence.** A future status needs a ceiling, or the ledger refuses to build.
