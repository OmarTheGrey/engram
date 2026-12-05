---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TWIN-PLAN
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/configs/openrouter-endpoints/2026-12-01/deepseek_deepseek-v4-pro-0813.json
  - research/configs/h1-gatemem.json
  - docs/research/twin/07-integration-reopened.md
supersedes: none
---

**What.** The pilots' M1 endpoint, `deepseek/deepseek-v4-pro-0813` at `wafer/us`, lists a different input price from the one committed. For the lead's attention; it decides nothing.

**Why.** Read in passing by the reopened Twin research.

**Result.** The listing committed on 2026-12-01, `research/configs/openrouter-endpoints/2026-12-01/deepseek_deepseek-v4-pro-0813.json` (one line, line 1, the `wafer/us` endpoint), gives a prompt price of 0.000000111 dollars per token, 0.111 per million. OpenRouter's live listing read on 2026-12-05, https://openrouter.ai/api/v1/models/deepseek/deepseek-v4-pro-0813/endpoints, gives 0.000001, 1.00 per million. Output (4.3 per million) and cache read (0.097) are unchanged. H1's configs pin `wafer/us` (`research/configs/h1-gatemem.json`, line 19). The cause was not checked.

**Consequence.** The pilot budget has not been re-read; card TW59's proposals give no dollar figure.
