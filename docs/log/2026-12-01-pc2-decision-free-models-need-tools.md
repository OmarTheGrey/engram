---
date: 2026-12-01
author: claude-agent
type: decision
card: PC2
chapter: design
pillar: research
hypothesis: H4
evidence:
  - research/configs/pilot-roster.json
  - research/configs/openrouter-endpoints.json
supersedes: none
---

**What.** A free endpoint without tool calling is not admitted: free models serve only the answer call, and must hold every parameter it sends (`max_tokens`, `seed`, `tools`, and `reasoning` where pi-ai sends it).

**Why.** The card leaves open whether a free endpoint without tools may serve pilots that need none. The free models are for H4's pilot, which runs the enforced condition, and that condition gives the agent memory tools. The judges are fixed and the lints run on M1, so no pilot plans a free model in a tool-free role; admitting one would fill a slot no pilot calls.

**Result.** No free model was excluded for tools alone on 2026-12-01 (the two Lyria models fail on output modality first).

**Consequence.** If a pilot later wants a free lint model, its role is added to `rule.free.roles` and the roster regenerated.
