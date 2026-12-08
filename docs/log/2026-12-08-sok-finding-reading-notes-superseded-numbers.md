---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: none
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - docs/readings/litreview/2609.01836-authorization-laundering.md
  - papers/sok/corpus/evidence/controls-a.json
supersedes: none
---

**What.** Some reading notes in `docs/readings/litreview` hold numbers of an earlier arXiv version of their paper, and some miss arms reported in appendices.

**Why.** The SoK paper re-read the full text of every paper whose numbers it tabulates, at the latest version, and compared with the notes.

**Result.** The note on arXiv 2609.01836 gives the cited-source filter as 25.3 to 7.3 percent unauthorised and 93.3 to 53.8 percent legitimate actions; version 2 of the paper gives 23.5 to 7.3 and 93.1 to 53.2 (the record for 2609.01836 in `papers/sok/corpus/evidence/controls-a.json`, with table and quotation). Three comparisons of an instructed policy with an enforced one sat in appendices the notes had not covered.

**Consequence.** A number about a paper is taken from its latest version with its location, as `papers/sok/README.md` rule 3 states. Thesis text that quotes a reading note's number should be checked against the paper before submission.
