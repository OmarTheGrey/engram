---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: PC21
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/analysis/freeze.py
  - research/scripts/h1_table.py
  - research/tests/test_analysis.py
supersedes: none
---

**What.** With the flag gone, a table held to no freeze still wrote `decides: true` and a registered verdict on H1.

**Why.** The old refusal had kept a run without a freeze from reading as a test. Only the freeze record, two levels down, said otherwise, and the path with no `statistics` field said nothing. The card's review found it on planted sessions.

**Result.** Held to no milestone, every table now decides nothing: no decision block, a mark at the top, and what the rule would read under a name and in words that are no verdict. F2, H1's figure, the register and the page read the mark; the register refuses it on a hypothesis result.

**Consequence.** A paid run before `prereg-v1` cannot be quoted as a registered test.
