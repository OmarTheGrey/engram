---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: none
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - papers/sok/VENUES.md
  - papers/sok/corpus/selection.tsv
  - papers/sok/README.md
supersedes: none
---

**What.** The first of the project's two papers, the systematisation of knowledge on governing agent memory, is written in IEEE compsoc format at 13 pages of body, from the literature alone, without naming the plane, and limited to 80 to 90 sources.

**Why.** The lead approved the proposed shape ("go with your recommendation, dive in") and then set the limit: "limit the number of papers used in the paper to ariund 80 to 90 papers as thats more than enough for a SOK and any more papers is suspisciously high".

**Result.** `papers/sok/corpus/selection.tsv` lists the analysed sources, and `papers/sok/build.py` fails when the citations and that list differ. `papers/sok/VENUES.md` gives the plan: arXiv first, USENIX Security '27 cycle 2 if ready, IEEE S&P 2028 otherwise.

**Consequence.** Every in-scope paper left out carries a recorded reason. Submission, authorship and the disclosure of generative tools stay with the lead.
