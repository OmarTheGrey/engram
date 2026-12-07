---
date: 2026-12-07
author: claude-orchestrator
type: decision
card: TW12
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/grant-facet.ts
  - packages/core/test/unit/twin/grant-facet-cases.test.ts
  - packages/mcp/test/twin-grant-facet.test.ts
supersedes: none
---

**What.** A facet grant can revoke a holder: `revoke: <holder>` (`--revoke`, the route, `twin_grant_facet`) removes, from each fact of the facet, every grant naming that holder, whatever its expiry, class or mode. It is given alone, planned and confirmed as an addition is, each fact one `Plane.changeGrants` through `judgeGrantChange` naming its planned version, each its own event; a fact carrying none is listed as refused under `engram/grant/unchanged`.

**Why.** The review found that `--remove` matches a grant exactly, so withdrawing access granted at different times needed one exact grant per expiry.

**Result.** Tested in core, on the CLI and over MCP: Sam's grants of two expiries and modes are removed, Kim's stays.

**Consequence.** None beyond the card.
