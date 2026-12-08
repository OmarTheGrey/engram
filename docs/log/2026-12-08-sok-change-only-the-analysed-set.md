---
date: 2026-12-08
author: claude-orchestrator
type: change
card: none
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - papers/sok/sec/abstract.tex
  - papers/sok/sec/intro.tex
  - papers/sok/sec/method.tex
  - papers/sok/sec/validity.tex
  - papers/sok/figures/flow.tex
supersedes: none
---

**What.** On the lead's word, the SoK paper counts only its 90 analysed sources. Removed: the 284 coded candidates and the 189 in scope (abstract, Contributions, Method), the reading corpus's source counts, the papers the top-up opened, coded and added, the breakdown of in-scope papers left out, the 16 dropped in review, and Threats to Validity's "papers left out carry a recorded reason". The flow figure now runs from the two sources straight to the 90, with 50 of them from the top-up.

**Why.** The lead's instruction of 2026-12-08.

**Result.** No count of papers outside the 90 remains in the text or figures. `make sok` builds cleanly and `make sok CHECK=1` reports no problem.

**Consequence.** The paper no longer shows the selection's denominator or the recorded reasons for leaving papers out, which a reviewer may ask for. The data stays in `papers/sok/corpus/`.
