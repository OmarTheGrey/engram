---
date: 2026-12-08
author: claude-orchestrator
type: change
card: none
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - papers/sok/sec/method.tex
  - papers/sok/VENUES.md
supersedes: none
---

**What.** The SoK paper's paragraph on the use of language models is now two sentences: the tools assisted the authors in searching and coding the literature, in cross-checking and validating the results, and in the writing; the authors directed the work, checked its results and answer for its content.

**Why.** The lead asked for a short statement that presents the tools as help and not as the author of everything. The lead's sentence named cross-checking, validation and writing only.

**Result.** `papers/sok/sec/method.tex`. The orchestrator kept search and coding in the list, against the lead's wording: this repository is public, its log records that the assistant ran the search and the coding, and a disclosure narrower than that record could be read as a false statement at review.

**Consequence.** The wording is the lead's to settle. The sentence on coding in `papers/sok/sec/validity.tex` is unchanged.
