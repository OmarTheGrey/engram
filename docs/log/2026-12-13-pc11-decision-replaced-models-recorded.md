---
date: 2026-12-13
author: claude-agent
type: decision
card: PC11
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/openrouter-endpoints.json
  - research/configs/openrouter-endpoints/2026-12-13/nvidia_nemotron-3-ultra-550b-a55b.json
  - research/configs/openrouter-endpoints/2026-12-13/openai_gpt-oss-20b.json
supersedes: none
---

**What.** Nemotron 3 Ultra and gpt-oss-20b, read on 2026-12-13 and then replaced by the lead, keep their listings and snapshot entries with no pin.

**Why.** The orchestrating session asked that what was read about Ultra be recorded; gpt-oss-20b, read before the lead's "replace gpt oss with nemotron 3.5 super vl", is kept the same way.

**Result.** By the amended rule Ultra would have been `deepinfra/fp4/flex` (fp4, the else case, 0.4 and 1.76) and gpt-oss-20b `deepinfra/bf16/flex` (0.024 and 0.112).

**Consequence.** Neither is a pilot slot.
