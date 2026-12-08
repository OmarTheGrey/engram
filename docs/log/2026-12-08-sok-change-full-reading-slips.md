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
  - papers/sok/generated/counts.tex
supersedes: none
---

**What.** On the lead's request, the whole SoK paper was read after the release promise was removed. Two slips in the Introduction were fixed: 50 of 90 analysed sources is "more than half", not "half", and the formalisation of governed memory is attributed to the survey already named in that sentence, not to "one" other.

**Why.** Both sentences misstated what the paper's own counts and citations show.

**Result.** Every sentence whose grammar or arithmetic depends on a generated count agrees with `papers/sok/generated/counts.tex` (for example, the eight reversals are three, three and two). The build has no undefined reference and no overfull line, and `make sok CHECK=1` reports no problem.

**Consequence.** No further release wording remains in the paper's text.
