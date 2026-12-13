---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: PC12
chapter: design
pillar: research
hypothesis: H1
evidence:
  - research/configs/interim/manifest.json
  - research/configs/interim/interim-h1-gatemem-judge2.json
supersedes: none
---

**What.** The second judge of H1's interim replies is Nemotron 3.5 Lightning, not Gemma 4 31B as the card's draft had it.

**Why.** Gemma 4 31B is the interim agent, so the draft would have had it judge its own replies, against the card's own rule. Of the two left, Gemma 4 26B A4B shares the agent's family, and a judge's preference for its own family's replies is the bias the rule guards against; Lightning is another maker's model and another model than the first judge.

**Result.** The judge2 config, its first 25 checkpoints under C2 to C5 (the first 100 judged replies), replays the agent's calls from the main run's cassettes, so only judge calls are new: 100 to 300 requests.

**Consequence.** Lightning lists no structured output; the judge prompt parses text, so none is needed.
