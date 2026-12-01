---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: H5
evidence:
  - research/configs/pilot-design.json
  - research/configs/pilot-roster.json
  - research/configs/spend-ratios.json
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** The lead answered on 2026-12-01: "update the simulator from 4.1 to 6 terra". H5's tau2 user simulator is the roster's judge slot, `openai/gpt-6.1-terra` at its pinned endpoint, with no temperature and reasoning effort none, in place of H5P's drafted gpt-4.1.

**Why.** The lead's choice; it also removes the condition that gpt-4.1 had no ratio the cap could count, since terra's ratio is already in `research/configs/spend-ratios.json` at `openai`.

**Result.** At terra's 1 and 5 dollars per million, an H5 session costs 0.315 high (0.022 low), against 0.461 with gpt-4.1; H5's minimum drops from 87.77 to 60.15 high, so H1 gives up 35.15 instead of 62.77.

**Consequence.** No gpt-4.1 ratio is added. Card PC1 changes H5P's text (`docs/log/2026-12-01-pc3-finding-h5p-names-gpt-4-1.md`).
