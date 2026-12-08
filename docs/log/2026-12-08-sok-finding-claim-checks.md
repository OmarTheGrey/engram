---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: none
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - papers/sok/review/claims-check-0.json
  - papers/sok/review/claims-check-r2-0.json
  - papers/sok/review/extract_claims.py
  - papers/sok/generated/counts.tex
supersedes: none
---

**What.** Every sentence of the SoK paper that cites a source was checked against that source by agents that had not written it, once on the first draft and once on the revision.

**Why.** A paper drafted with a language model can attribute a number to the wrong arm, model or setting while every number in it still exists in the source.

**Result.** The counts are `\nClaimsChecked`, `\nClaimsNotOk` and `\nClaimsWrong` in `papers/sok/generated/counts.tex`, computed from `papers/sok/review/claims-check-*.json`: 533 pairs checked, 124 imprecise, overstated or wrong, 10 of them wrong. Typical errors: one model's result stated as general, a baseline taken from another table, a mechanism described more strongly than its paper does, a table mark the paper does not support. All were corrected.

**Consequence.** The corrections of the second pass were not checked again, and the paper says so. Thesis chapters written the same way need the same check before submission.
