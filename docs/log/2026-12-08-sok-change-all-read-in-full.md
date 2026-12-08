---
date: 2026-12-08
author: claude-orchestrator
type: change
card: none
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - papers/sok/sec/intro.tex
  - papers/sok/sec/method.tex
  - papers/sok/figures/flow.tex
supersedes: none
---

**What.** The SoK paper no longer implies that some analysed papers went unread. The lead stated that every analysed paper was read in full. The Contributions, the Method's Verification paragraph and the screening flow figure now say so, and give the 56 papers with a verification record as a separate, stricter step, not as the only ones read. The Method's "a set whose numbers we could check in the full text to a census we could not" now reads "a selection of them, not a census", and "Coding from abstracts and notes is not enough" is gone.

**Why.** The lead's statement of 2026-12-08 about the authors' own reading.

**Result.** `make sok` builds with no undefined reference or overfull line; `make sok CHECK=1` reports no problem.

**Consequence.** The claim of a full reading rests on the authors' word; the verification records remain the evidence for the 56.
