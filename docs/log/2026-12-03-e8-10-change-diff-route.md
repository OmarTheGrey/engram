---
date: 2026-12-03
author: claude-agent
type: change
card: E8.10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/server/src/contract.ts
  - packages/server/test/diff.test.ts
  - packages/server/test/leakage.test.ts
  - packages/server/test/contract.test.ts
  - sdk/openapi.json
supersedes: none
---

**What.** `POST /api/v1/diff` (operation `scopeDiff`) answers core's `scopeDiff` at the server's clock, with its contract shapes (`DiffPoint`, `DiffSide`, `DiffEntry`, `DiffCounts`, `ScopeDiff`, `DiffRequest`) and `make api`.

**Why.** The inspector calls only the generated client, and no route served a scope at an earlier point.

**Result.** 4 route tests (a member's counts and causes; the defaults; refusal alike for a scope holding items and one holding none, no event appended; 400 for a point after the clock, a seq past the last event, or a malformed point); the contract test hits the route; the leak suite probes it for every probe actor over four scopes, two points each, and compares a scope holding canaries with one holding none. `make api-check` passes.

**Consequence.** The leakage row moves (its own measurement entry).
