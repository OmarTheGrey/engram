---
date: 2026-12-01
author: claude-agent
type: decision
card: PC1
chapter: design
pillar: research
hypothesis: H5
evidence:
  - docs/tasks/lead-decisions.md
  - docs/tasks/H5P.md
  - docs/research/preregistration.md
supersedes: docs/log/2026-12-01-pc1-decision-h5p-simulator-terra.md
---

**What.** Card H5P's draft routes tau2's retail judge to `openrouter/openai/gpt-6.1-terra`, as the simulator, by the lead's answer of 2026-12-01, "Retail judge to terra too"; row 22 owes no ratio any more.

**Why.** The earlier entry kept the retail judge on gpt-4.1 because the lead's answer named the simulator only, and asked the lead; the lead answered.

**Result.** Rows 14 and 22, the Models, Cost and harness card bullets of the draft, and the decision sheet's item 21 say so; terra's ratio at `openai` is in `research/configs/spend-ratios.json`. The draft remains the lead's to approve.

**Consequence.** The harness card routes both the simulator and the retail judge to terra.
