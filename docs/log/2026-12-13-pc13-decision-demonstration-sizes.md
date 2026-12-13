---
date: 2026-12-13
author: claude-orchestrator
type: decision
card: PC13
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/arms-cost.json
  - research/results/h1-arms-cost.json
supersedes: none
---

**What.** The demonstration (E2) runs its six arms on M1 over all 3,344 test probes, and arms A, B and C on the six H4 members over the first 600 probes of a seeded order stratified by probe kind, Muse Glimmer 30B over 300; every arm's context is the registered shared retrieval's top 20 over what its path admits.

**Why.** The evaluation plan priced "three conditions, seven models" at about 13 dollars without the cost model's reasoning allowance. At 1,000 probes a member the recount gave 34.59 at the high estimate and the programme 146.98, three dollars under the ceiling; at 600 it gives 28.07 and 140.47, near the plan's margin. Twenty items keep the full benchmark's context inside one call.

**Result.** 33,308 calls in all (`arms.E2.calls`).

**Consequence.** The members' columns support per-model estimates, the whole split M1's.
