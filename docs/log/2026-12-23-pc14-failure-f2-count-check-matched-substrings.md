---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: PC14
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - research/scripts/f2_figure.py
  - research/tests/test_instruction_arm.py
supersedes: none
---

**What.** F2's check of each parameter count against the listing's words was a plain substring test. The review probed it on the committed config: Nemotron 3.5 Super VL with 20 billion total was accepted ("20B" inside "120B"), its active 2 accepted ("2B" inside "12B"), and M1's total 5 accepted ("5B" inside "35B"). The docstring and the F2 sizes decision both claimed no count could pass unchecked.

**Why.** A dropped leading digit, the likeliest typo, leaves a substring of the true count.

**Result.** The three cases, and 45 against "2.45B", were added as refusals and failed first. Counts now match only where no digit or decimal point comes before them. The committed counts still pass; no figure moved.

**Consequence.** A dropped leading digit is refused. A dropped trailing digit or a swap was still accepted; a later failure entry closes that.
