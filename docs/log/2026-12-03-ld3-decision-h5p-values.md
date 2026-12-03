---
date: 2026-12-03
author: claude-agent
type: decision
card: LD3
chapter: design
pillar: distill
hypothesis: H5
evidence:
  - docs/tasks/H5P.md
  - docs/research/preregistration.md
  - research/results/h1-pilot-design.json
  - packages/bench/PINS.md
  - docs/readings/litreview/2506.07982-tau2-bench.md
  - docs/readings/litreview/2409.07429-awm.md
supersedes: none
---

**What.** Card H5P's twenty-two values are decided by the orchestrating session under the lead's instruction "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me" (decision 1).

**Why.** Each value was the lead's; no pilot data exist, so item 9 holds.

**Result.** Each value was checked against ADR 0054, the pilot design, tau2-bench at `fc0055dc` (splits, hashes, `max_steps`, temperatures) and the literature review. Verdicts, with reasons in `docs/tasks/H5P.md`:

|row|verdict|
|---|---|
|1|accepted|
|2|accepted|
|3|accepted|
|4|accepted|
|5|accepted|
|6|accepted|
|7|accepted|
|8|accepted|
|9|accepted|
|10|accepted|
|11|accepted|
|12|accepted|
|13|changed|
|14|accepted|
|15|accepted|
|16|accepted|
|17|accepted|
|18|accepted|
|19|accepted|
|20|accepted|
|21|accepted|
|22|accepted|

Row 13 changed: the power simulation is the confirmatory design's, no precondition of H5's pilot. Row 4's task-id order is the split file's numeric order. Row 6 keeps 30 unread pilot sessions (finding entry).

**Consequence.** H5's pilot waits on the harness card alone; H5's registered fields stay unchanged.
