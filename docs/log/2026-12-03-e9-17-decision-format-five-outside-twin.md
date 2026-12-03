---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.17
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/scripts/dogfood-report.ts
  - packages/core/src/dogfood.ts
  - packages/core/test/unit/dogfood-report.test.ts
supersedes: none
---

**What.** The landing judgement is an option of `dogfoodReport`, off by default, and the script turns it on for every policy whose id is not `profile.twin`; with it the report is format 5, without it format 4, byte for byte as before.

**Why.** The card forbids changing the report's output under the twin profile, and `dogfood-report.test.ts` pins format 4's exact keys. An explicit flag was the alternative: a member who forgot it would get a report silent on three of the Knowledge rules.

**Result.** The twin's report, its tests and every other caller (card E9.15's audit report, the stateful test) are unchanged; a test runs the script under the twin profile on a seeded Knowledge log and gets format 4.

**Consequence.** For the lead: turning landings on for the twin is one line, best after the twin dogfood so the three twin reports share one format.
