---
date: 2026-12-01
author: claude-agent
type: decision
card: PC2
chapter: design
pillar: research
hypothesis: H1
evidence:
  - research/configs/pilot-roster.json
supersedes: none
---

**What.** The judge slot is listed under `unpinned` with its reasons, not on the roster with a pin.

**Why.** The rule pins an endpoint only where it honours `seed` and holds every parameter the role sends. No endpoint of `openai/gpt-6.1-terra` lists `temperature`, which both judges send; under `require_parameters: true` OpenRouter would refuse the first call. Card R6 stopped and reported in the same case rather than pin. Dropping `temperature` would change the judge's call, which is the lead's to decide.

**Result.** `unpinned` names the model, its roles, the parameters, every endpoint's gap, the absence from pi-ai's catalogue, and what seed-first on seed alone would pick (`openai`).

**Consequence.** Once the lead answers, the slot's roles or the judge change in the config and the script pins it.
