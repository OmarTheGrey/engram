---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: PC14
chapter: implementation
pillar: research
hypothesis: H4
evidence:
  - research/configs/pilot-e1-gemma-4-31b.json
  - docs/tasks/PC19.md
supersedes: none
---

**What.** Two points from the review. First, E1's six configs carry H4's cumulative cap, 46.21 dollars. If H4's run spends close to that cap, E1 pauses at its first session (exit 4) until card PC19 writes E1's own cap, 70.11. This fails safe, but PC19 cannot be skipped before E1's paid run. Second, the main checkout holds two untracked empty files, `verify.ts` (10:59) and `packages/runner/test/judge-check.test.ts` (11:12). PC14's last commit was at 10:39, so neither is PC14's, and they were left for the agent that made them.

**Why.** The cap is shared until PC19 moves it. Other round 4 agents are working on this machine.

**Result.** Nothing changed for either point.

**Consequence.** The orchestrating session checks the two files before the round closes.
