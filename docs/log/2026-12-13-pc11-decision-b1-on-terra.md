---
date: 2026-12-13
author: claude-agent
type: decision
card: PC11
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/pilot-roster.json
  - research/configs/pilot-h1-b1.json
  - docs/readings/litreview/2606.18829-gatemem.md
supersedes: none
---

**What.** B1's reference agent runs GPT-6.1 Terra at `openai/flex`, judged by DeepSeek V4.1 Flash, and is compared with the GateMem paper's GPT-5.4 band, by the lead's decision of 2026-12-13: "we can the tests on terra vs the paper's gpt 5.4 results no problem since theyre the same model family, log that decision and go for terra".

**Why.** The lead chose Terra over GPT-5.4 and DeepSeek ("on gpt 6.1 terra not 5.4"), and closed the question of Gate B's exception (a).

**Result.** The paper's note and the pinned GateMem data hold no Terra or DeepSeek row; the registered band stands. A limit, stated once: Terra is a later model of the family, so a result outside the band does not by itself separate a harness difference from a model difference. B1 costs 0.86 dollars at the high (`research/results/h1-pilot-design.json`, `pilots.H1.cost_by_part.pilot-h1-b1`).

**Consequence.** The registered config keeps GPT-5.4.
