---
date: 2026-12-08
author: claude-orchestrator
type: decision
card: none
chapter: related-work
pillar: research
hypothesis: none
evidence:
  - papers/sok/sec/validity.tex
  - papers/sok/review/pc-review.md
  - papers/sok/VENUES.md
supersedes: none
---

**What.** The SoK paper's section on threats to validity states, without naming the plane, that its authors are building a layer that enforces memory policy outside the model, and that the paper's thesis agrees with that design.

**Why.** The internal review asked for it (`papers/sok/review/pc-review.md`, required change 10): the seed corpus was gathered for this project, and a reader weighing the paper's conclusions is entitled to know. The earlier decision to keep the plane out of the paper stands, since the sentence names nothing and an anonymous submission stays anonymous.

**Result.** The sentence is in `papers/sok/sec/validity.tex`, with the four controls the paper applied against that bias.

**Consequence.** Decided under delegation; the lead may reword or remove it, and `papers/sok/VENUES.md` lists it among the things to check before submission. A venue's conflict-of-interest form should say the same.
