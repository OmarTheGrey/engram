---
date: 2026-12-13
author: claude-orchestrator
type: finding
card: PC12
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/openrouter-endpoints/2026-12-13/models.json
  - research/configs/interim/free-endpoints.json
supersedes: none
---

**What.** OpenRouter's model list of 2026-12-13 lists no free DeepSeek model and no free Qwen4-35B-A3B.

**Why.** The lead's first word named free endpoints "from deepseek and nvidia models"; the listing card PC11 committed is the record.

**Result.** Its DeepSeek ids are paid, `:batch` or `:tee`. So no interim run uses DeepSeek, the registered judge (DeepSeek V4.1 Flash) is never called by an interim run, and M1's registered fallback, Gemma 4 31B, is the interim agent, as the lead's second word ("the two gemma 4 free endpoints") allows.

**Consequence.** The interim judge is Nemotron 3.5 Super VL, another model than the paid judge, which is why an interim row is never set beside a paid row.
