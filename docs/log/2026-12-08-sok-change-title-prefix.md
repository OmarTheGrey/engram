---
date: 2026-12-08
author: claude-orchestrator
type: change
card: none
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - papers/sok/main.tex
  - papers/sok/VENUES.md
supersedes: none
---

**What.** On the lead's word, the SoK paper's title drops its "SoK:" prefix and reads "Who Decides What an Agent Remembers? Governing Long-Term Memory in LLM Agents". The same commit puts in the four author names that the previous commit, `2026-12-08-sok-change-author-names.md`, describes: its script failed after deleting one comment, and that commit carried no names.

**Why.** The lead's instruction of 2026-12-08, which called the prefix tacky.

**Result.** `papers/sok/main.tex` and `papers/sok/README.md`; the paper builds with no problem reported.

**Consequence.** USENIX Security, IEEE S&P and IEEE SaTML all require the prefix on a SoK submission, so it returns for any of them; `papers/sok/VENUES.md` says so. An arXiv preprint does not need it.
