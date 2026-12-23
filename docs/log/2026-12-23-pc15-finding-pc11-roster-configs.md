---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: PC15
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/test/rv6-endpoints.test.ts
  - packages/runner/test/pc12-interim.test.ts
  - research/tests/test_run_limits.py
  - research/tests/test_interim_tier.py
supersedes: none
---

**What.** Card R6's endpoint test and the run-limits test held every experiment config not named `pilot-` to the old M1 and the registered list, and the interim test counted sessions from conditions alone. The evaluation arms' configs (`e<n>-`) run on card PC11's roster as the pilots do, so both tests now treat them as pilots (roster pins; turn limit, no cap until card PC19), gate D's interim total moves to 3,939 to 5,871, and the interim test counts a guard arm's sessions as a condition's, at the manifest's new `gatemem-guard` shape (4 to 10 requests a session).

**Why.** The first full run of the runner project failed four endpoint cases on the new configs.

**Result.** The runner project and the research tests pass.

**Consequence.** Cards writing later arms' configs inherit both checks.