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
supersedes: none
---

**What.** Card R6's endpoint test held every experiment config not named `pilot-` to the 2026-11-26 snapshot's M1 (DeepSeek V4 Flash), and the interim test counted a run's sessions from its conditions alone. The evaluation arms' configs (`e<n>-`) run on card PC11's roster as the pilots do, so the endpoint test now checks them against the roster, and the interim test counts a guard arm's sessions as a condition's, at the manifest's new `gatemem-guard` shape (4 to 10 requests a session, the pre-registration's 400 to 1,000 for E3's interim run).

**Why.** The first full run of the runner project failed four endpoint cases on the new configs.

**Result.** The runner project passes.

**Consequence.** Cards writing later arms' configs inherit both checks.