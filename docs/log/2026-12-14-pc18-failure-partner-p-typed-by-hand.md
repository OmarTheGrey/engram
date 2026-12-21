---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: H1
evidence:
  - research/analysis/partner.py
  - research/tests/test_analysis.py
  - research/tests/test_h2_coprimary.py
supersedes: none
---

**What.** H1's and H2's thesis tables took the other's primary p-value as a number typed into their config (`other_primary_p`, `h1_primary_p`), against AGENTS.md rule 9; an independent review confirmed it.

**Why.** The confirmatory table's `other_primary_p` was carried over without asking where the number would come from.

**Result.** Each table now reads the partner's p-value from its committed result (`h2_result` at `primary_p`, `h1_result` at `primary.randomisation.p`), after checking the file's sha256 against its MANIFEST row or a sha256 the config names; a missing file leaves the decision undecided with the 2p to 3p range; a stale or edited file is refused, and so is any key a thesis script does not read. The result records the value read, not the partner's hash, so neither table's bytes move when the other is regenerated.

**Consequence.** Building H1, then H2, then H1 again reaches a fixed point.
