---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW6
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/plane.ts
  - packages/core/test/unit/plane/read-within.test.ts
  - docs/decisions/0047-by-id-read-and-scope-list.md
supersedes: none
---

**What.** `Plane.read` takes an optional narrowing, `ReadQuery.within` (scopes, an owner, classes, origins, held candidates), built once for every Twin card by card TW6's review fix pass; decided by the orchestrating session under the lead's words of 2026-12-05.

**Why.** The profile was a no-text read of everything: it explained every item, counted each toward utility, could be cut by a read limit, and told a former grantee that an expired-grant fact existed (`filtered 1`).

**Result.** A narrowed read keeps matching items before ranking, drops grant-reached items the filter does not admit before counting (ADR 0047's by-id rule, amended), and says it was narrowed. On request it answers each returned item's origin from the log and the reader's own held candidates apart. Absent, the read is unchanged; the rows and replays that reach it were rerun (the change entry).

**Consequence.** Card TW13's ask reads through the same option.
