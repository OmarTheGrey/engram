---
date: 2027-01-02
author: claude-orchestrator
type: decision
card: PC21
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/analysis/partner.py
  - research/tests/test_freeze.py
supersedes: none
---

**What.** With no milestone, a table records the last commit that changed a file its manifest covers, and reads its partner's p-value only from a result the same analysis made.

**Why.** HEAD would change a result's bytes at every later commit, so `make test-repro` could never reproduce it. The milestone was also what tied H1's table to H2's; without it, two analyses could meet in one Holm step.

**Result.** `freeze.commit` gives the sha, or why there is none, and any covered file not committed; `freeze.analysis_sha256` must match the partner's. The highest `prereg-vN` milestone is held to, and a tag without its milestone is refused, never read as no freeze.

**Consequence.** A change to the analysis between the two tables means rerunning the first, offline.
