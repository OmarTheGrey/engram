---
date: 2026-12-01
author: claude-agent
type: change
card: X22
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/scripts/spend.ts
  - packages/runner/test/spend-cap.test.ts
  - docs/tasks/prereg-v1-plan.md
  - make spend
supersedes: none
---

**What.** No operator step is left for the spend cap: the spend root defaults to `<home>/.engram/spend`, the pilot configs carry the cap, and `make spend` (`packages/runner/scripts/spend.ts`) prints the billed total under the root by config, the calls recorded with no ratio, and what is left under `ENGRAM_SPEND_CAP_USD`, offline, with no model call and nothing written. The runbook in `docs/tasks/prereg-v1-plan.md` says where spend is recorded, how to read it, and how another machine's counts.

**Why.** The lead's request of 2026-12-01 to automate, or at least log, the operator's step.

**Result.** spend-cap.test.ts: 24 pass, among them a spawned run capped by its config on the default root of a temporary home (exit 4, no call), and a spawned `make spend`. Two mutations (the root not made, the default moved) are each caught.

**Consequence.** AGENTS.md and CLAUDE.md name the default root, the config cap and `make spend`.
