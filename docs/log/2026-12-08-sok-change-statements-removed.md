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
  - papers/sok/sec/method.tex
  - papers/sok/VENUES.md
supersedes: none
---

**What.** On the lead's word, the SoK paper lost its Ethics Considerations and Open Science sections (`papers/sok/sec/statements.tex`, deleted) and the red note in the Method section that asked the authors to state which numbers they had re-checked by hand. The lead reported having checked them.

**Why.** The lead's instruction of 2026-12-08.

**Result.** `make sok` builds the paper with no red note left; the note's macro is gone from `papers/sok/main.tex`. The paragraph on the use of language models is otherwise unchanged and does not itself say that a hand check was made.

**Consequence.** USENIX Security requires both removed sections, so they return for that venue; the text is in the branch's history at commit 6b14c323. `papers/sok/VENUES.md` records both points.
