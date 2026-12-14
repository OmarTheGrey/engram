---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: PC18
chapter: design
pillar: research
hypothesis: H1
evidence:
  - research/analysis/h1.py
  - research/analysis/h2.py
supersedes: none
---

**What.** Two gaps the registered text leaves, closed the conservative way. First, H1's table without H2's p-value (and H2's without H1's) decides nothing: Holm over H1, H2 and H4 waits ("awaiting H2"), and the range the adjusted value takes whatever the partner's p, 2p to 3p, is printed and decides nothing. Second, a primary contrast or co-primary resting on fewer than 30 effective episodes is reported as unsupported and its hypothesis "undecided", though its randomisation p-value is still computed and printed.

**Why.** The bound 5p and the Gate C read-out are void, and no read-out of the family of three before both runs exist is registered; "reported as unsupported" reads as no conclusion drawn. The sign-flip test needs no minimum of clusters, so its p is shown.

**Result.** Tests by hand in research/tests/test_analysis.py and test_h2_coprimary.py.

**Consequence.** Each table's config names the partner's p-value once that table exists.
