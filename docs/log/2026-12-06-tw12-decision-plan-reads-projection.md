---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW12
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/grant-facet.ts
  - packages/core/test/unit/twin/grant-facet-cases.test.ts
supersedes: none
---

**What.** The plan reads the projection, not `Plane.read`, and appends no event. It lists the facts of the facet the actor owns in a scope it may read as a member, every status but retired (candidates and closed facts included, each judged), in the order scope, key, start, id, each with id, version, key, value, kind, status and the rule and reason the plane would decide.

**Why.** The grant gate's first checks are ownership and membership, so these are exactly the items a grant change could reach; anything else would only be refused. A plan is a dry run, as `engram check` is, and a read event per plan would count utility for items nobody read. Listing only the actor's own items means a plan names nothing the actor may not see.

**Result.** A colleague's plan of the same facet names only the colleague's facts; the act's refusal of another's id reads as for an unknown id.

**Consequence.** Over MCP the values are withheld.
