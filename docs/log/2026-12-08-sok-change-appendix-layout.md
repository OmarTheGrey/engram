---
date: 2026-12-08
author: claude-orchestrator
type: change
card: none
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - papers/sok/sec/appendix.tex
  - papers/sok/build.py
  - papers/sok/main.tex
supersedes: none
---

**What.** The SoK paper's appendix was relaid. The table of deployed systems is grouped under headings by kind, in place of a column naming the kind, at footnote size and the width of a column, where before it was shrunk to fit. Its long names wrap under a hanging indent. The figures and tables follow the text in order (the float package's `H` placement), where before they floated apart and the last table sat alone in the middle of a page.

**Why.** The lead found the appendix messy and unaligned on 2026-12-08.

**Result.** `papers/sok/build.py` writes the grouped rows; the paper builds with no problem and no overfull box, still 17 pages. No number changed.

**Consequence.** None.
