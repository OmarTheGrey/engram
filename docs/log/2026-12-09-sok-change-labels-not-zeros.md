---
date: 2026-12-09
author: claude-orchestrator
type: change
card: none
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - papers/sok/sec/abstract.tex
  - papers/sok/sec/evidence.tex
  - papers/sok/sec/conclusion.tex
supersedes: none
---

**What.** The SoK paper no longer leads with "10 of 11 deterministic controls report zero". The abstract now opens its results with the dependence of content-reading controls on who evaluates and with the told-against-enforced comparisons, and states the deterministic result last, as one about labels: such rules are only as good as their labels, 9 of 11 report zero by construction once the label is given, every failure found was of the label or the path, and 5 of the 11 experiments set the label by hand. Finding 2 and the conclusion were reworded to match.

**Why.** A reader raised on 2026-12-09 that a zero from a deterministic rule given a correct label is expected, not found, and the lead agreed. What is not obvious is where such controls fail and that the label was often supplied by hand.

**Result.** No number changed; the paper builds with no problem reported and the body still ends on page 13.

**Consequence.** The open problem P1, labels for what agents write without a model in the decision, is now what the abstract points to.
