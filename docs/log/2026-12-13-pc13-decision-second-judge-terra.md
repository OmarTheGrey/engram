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
  - research/configs/openrouter-endpoints/2026-12-13/openai_gpt-6.1-terra.json
  - research/configs/pilot-roster.json
supersedes: none
---

**What.** The judge check's second judge (E7) is GPT-6.1 Terra on `openai/flex`, the roster's B1 slot, sent no temperature and reasoning effort none.

**Why.** Card GV47 asks for a provider other than the deciding judge's (DeepSeek). Gemma 4 31B and the Nemotron models answer in H4 and E1, so they would judge their own family's replies; Terra answers only B1, which is not drawn. Its saved endpoint listing names `seed` and `structured_outputs`, which the judge sends, though the roster's B1 entry lists only the agent's parameters.

**Result.** 200 replies, one to three attempts: 0.10 to 2.08 billed dollars by the recount.

**Consequence.** Card GV47 pins the judge's parameters at that endpoint, and its listing is read again before the call.
