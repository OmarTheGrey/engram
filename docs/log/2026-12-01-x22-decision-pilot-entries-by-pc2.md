---
date: 2026-12-01
author: claude-agent
type: decision
card: X22
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/spend-ratios.json
  - docs/tasks/poc-plan.md
supersedes: none
---

**What.** The pilots' models and endpoints (review finding X22-7) are not added by this card: card PC2, which merges after X22, writes their entries into `research/configs/spend-ratios.json` from its endpoint snapshot of 2026-12-01, in the format X22 defines, free models at ratio 0.

**Why.** The orchestrator's decision: PC2 holds the endpoint listing and the roster, and one file must stay the one source. Until then a pilot model with no entry at its endpoint refuses to run under a cap, the safe direction.

**Result.** The file holds the registered models' list entries and the registered pins (M1 at wafer/us, both gpt-4o judges at openai); gpt-6.1-terra has no catalogue price and no ratio.

**Consequence.** PC2 adds its entries with a source the pytest can check; `listed_price` in test_run_limits.py needs a branch for PC2's snapshot.
