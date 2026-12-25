---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/cedar.ts
  - packages/core/test/unit/policy/clearance.test.ts
supersedes: none
---

**What.** The Cedar export refuses a policy that sets `sensitivity.clearance` or `purposes.reach` (pair C9 of ADR 0041 decision 5). Categories, defaults and a purpose list without either decide nothing and export as if absent.

**Why.** A clearance keys a read on its declared purpose, which no request of the export carries, and on a level looked up by the item's category, a key known only per item, which Cedar reads by literal names alone; `make verify-policy`'s properties are proved of the presets, which set none, so nothing would show a translation agrees. The export refuses consent and trust options alike.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").

**Consequence.** A later card may translate it with a per-category attribute and prove it.
