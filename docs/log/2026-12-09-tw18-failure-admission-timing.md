---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/unit/policy/secrets.test.ts
supersedes: none
---

**What.** The final gates' first whole run of the core project failed one test outside the card: `secrets.test.ts`, "admission refuses a quadratic rule and a slow linear one" (card E2.9's timing admission of gitleaks rules), which admitted a rule it should refuse.

**Why.** The test compares timings, and it ran straight after the 800-run delegation property, with the machine under load; the card touches no secret rule or its admission.

**Result.** The file alone passes (254 tests); the core project's second whole run is the gate of record.

**Consequence.** Run timing-based tests away from a deep property run.
