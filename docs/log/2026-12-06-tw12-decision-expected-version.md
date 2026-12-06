---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW12
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/policy/grants.ts
  - packages/core/src/plane/grants.ts
  - docs/decisions/0034-grant-change-is-the-owners-governed-write.md
  - packages/core/test/unit/plane/grants.test.ts
supersedes: none
---

**What.** `Plane.changeGrants` takes an optional `{ version }` and refuses a change of an item at any other version under the new rule `engram/grant/stale` (ADR 0034's amendment of card TW12), checked after membership, source and owner and before anything about the item. The checks a grant change runs are now one function, `judgeGrantChange`, which the facet plan reads.

**Why.** The card had the act compare versions itself, outside the write queue, so a write queued between the check and the grant would slip through. Inside the gate, the decision and the commit under the log's lock see one version. It also closes, for callers that pass a version, the backlog row "A grant over text the owner never saw".

**Result.** Absent, every path decides byte for byte as before; a hidden id with any version is refused as an unknown one.

**Consequence.** `POST /grants` and `memory_grants` could pass it later (backlog row updated).
