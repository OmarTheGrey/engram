---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TWIN-PLAN
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/configs/spend-ratios.json
  - packages/runner/src/spend-cap.ts
  - research/configs/openrouter-endpoints/2026-12-01/deepseek_deepseek-v4-pro-0813.json
supersedes: none
---

**What.** At today's listed price, the runner's spend cap would count M1's input spend about nine times too low. For the lead; it decides nothing.

**Why.** It follows from the M1 input price finding of the same day.

**Result.** The cap converts each call's catalogue cost by the ratios in `research/configs/spend-ratios.json` (`RATIOS_FILE`, `packages/runner/src/spend-cap.ts`, line 65). M1's `wafer/us` entry (lines 25 to 28) takes its price from the listing of 2026-11-26, input 0.111 dollars per million against a catalogue 0.66, ratio 0.168182. At the 1.00 listed on 2026-12-05 the ratio would be about 1.515, so the ledger would record about one ninth of the real input spend, and the cap would pause a run well after real billing passed it (inferred from the ratio, not measured).

**Consequence.** The ratio has not been changed: registered configs and the cap are the lead's.
