---
date: 2026-12-01
author: claude-agent
type: decision
card: PC1
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - research/configs/spend-ratios.json
  - docs/tasks/X22.md
supersedes: none
---

**What.** Pre-tag condition 7 is marked done on 2026-12-01 by card X22, and the Models section's cap paragraph now names `research/configs/spend-ratios.json` as the ratios' source in place of `research/tests/test_run_limits.py`, with `ENGRAM_SPEND_CAP_USD=249.48` for the pilots.

**Why.** X22 merged as #184 on 2026-12-01 and moved the ratios into one config, per model and endpoint; the text still described the operator's credit check per shard as the stand-in.

**Result.** The condition and the Models paragraph say what the runner does; OpenRouter's credit balance stays the check of record.

**Consequence.** The credit-check fallback is no longer cited as the cap's mechanism.
