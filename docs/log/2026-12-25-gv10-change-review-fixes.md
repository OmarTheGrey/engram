---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/confirm.ts
  - packages/core/src/plane/withheld.ts
  - packages/core/src/audit/report.ts
  - packages/core/src/items.ts
  - packages/core/src/events.ts
  - packages/core/src/db/migrate.ts
  - packages/server/src/contract.ts
  - packages/server/src/disclosure.ts
  - packages/server/test/noninterference-kit.ts
  - packages/mcp/test/purpose.test.ts
  - packages/cli/test/guard.test.ts
supersedes: none
---

**What.** The review's four blocking findings closed. Confirm passes its policy (`unlessHeld` and `withholdLookup` now require it). `ExplainAbsentRequest` takes `purpose` and the route forwards it. The kit gains an above-clearance hidden kind under a clearance policy; it found the audit report's viewer counts (now counting rule 4) and an erase count (removed under the option). A read by id's and a candidates guard's reach count sums `item_counts`, now keyed by label (migration 21), plus an owner seek. MCP purpose tests on four tools, two skill examples, the card's CLI demonstration, corrected wording.

**Why.** Independent review of card GV10.

**Result.** Each fix had a failing test or probe first. Pilot-run code edited: `items.ts`, `events.ts`, `migrate.ts`, `audit/report.ts`. Registered bytes: gatemem fixture bench predictions sha256 9f24b09c (unchanged, 0 new calls); count.test's statement counts unchanged; presets set no clearance.

**Consequence.** Card GV11 builds on a clearance whose served surfaces are covered by noninterference.
