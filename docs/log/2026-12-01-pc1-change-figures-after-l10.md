---
date: 2026-12-01
author: claude-agent
type: change
card: PC1
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/h1-pilot-design.json
  - research/results/h2-cost-table.json
  - docs/log/2026-12-01-l10-finding-cost-figures-for-pc1.md
  - docs/decisions/0054-systems-thesis-with-pilot-proofs-of-concept.md
  - README.md
supersedes: none
---

**What.** After merging card L10 (#193, #194), every figure this card quotes was read again from main's files: H3's pilot 0.80 to 31.82 dollars and cap 189.33, H5's cap 249.48, total 17.30 to 249.47, L3's pilot 54 calls, the move H1 to H3 6.82, the sensitivities 636.40 and 268.93, and the confirmatory design 1,165.63 to 5,235.28 dollars for 348,845 to 660,299 calls.

**Why.** L10's longer contradiction prompt raised H3's lint estimate in the cost table, and PC3's rule carried it into the pilot design; the orchestrator accepted the new caps under the delegation, under the lead's 250.

**Result.** The pre-registration, roadmap, runbook and two of this card's entries carry the new values; ADR 0054 gets a dated amendment line; README.md's one sentence names the new total, as card L10's finding asked.

**Consequence.** The operator exports `ENGRAM_SPEND_CAP_USD=249.48`.
