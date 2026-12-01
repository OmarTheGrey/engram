---
date: 2026-12-01
author: claude-agent
type: decision
card: PC3
chapter: design
pillar: research
hypothesis: none
evidence:
  - AGENTS.md
  - docs/tasks/prereg-v1-plan.md
  - docs/tasks/PC5.md
  - docs/tasks/PC8.md
  - research/configs/pilot-design.json
supersedes: none
---

**What.** The operator exports `ENGRAM_SPEND_CAP_USD=249.42` for the whole programme; the smoke run and B1 take `ENGRAM_SPEND_CAP_USD=82.79` inline; card PC8 names the per-call cap check as a precondition. The orchestrator decided this under the delegation (verification findings N-1 and N-5).

**Why.** AGENTS.md said the operator sets nothing, PC5 set the cap to the ceiling, the smoke run and B1 carry no cap of their own, and nothing mechanical stopped a live H3 run before PC8.

**Result.** The lower of the variable and a config's cap holds, so the pilots' cumulative caps still bind, the two checks run under H1's 82.79, and the runner refuses a live lint run under the variable. AGENTS.md and CLAUDE.md, the runbook, PC5 and PC8 say so.

**Consequence.** Inline, the 82.79 cannot linger and starve H4.
