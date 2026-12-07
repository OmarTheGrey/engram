---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: PC10
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/configs/openrouter-endpoints.json
  - packages/runner/test/rv6-endpoints.test.ts
supersedes: none
---

**What.** A standard tier is an endpoint tag none of whose parts after the provider is `flex`, `spot`, `batch`, `priority` or `fast`. The brief named flex, spot and batch; the orchestrating session added priority and fast.

**Why.** Priority and fast are premium tiers, not the standard one the lead's rule names, and a pin should not move to one if its price falls below the standard tier's. Neither changes a pin today: `deepinfra/fp8/priority` (0.09, 0.27) and `wafer/fast` are dearer than `deepinfra/fp8`.

**Result.** The list is `amendments[0].standard_tier_excludes` in `research/configs/openrouter-endpoints.json`, and `ruleTag` in `packages/runner/test/rv6-endpoints.test.ts` reads it; a synthetic listing tests the flex exclusion, the provider exclusion, a missing parameter and a tie.

**Consequence.** A later pin reads the same list.
