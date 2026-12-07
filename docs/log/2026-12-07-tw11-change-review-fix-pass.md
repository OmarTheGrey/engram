---
date: 2026-12-07
author: claude-orchestrator
type: change
card: TW11
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/withheld.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/log/sqlite-bytes.ts
  - packages/core/test/unit/plane/withhold-side-doors.test.ts
  - packages/core/test/unit/log/sqlite-bytes.test.ts
  - packages/server/test/withhold.test.ts
  - docs/decisions/XXXX-withhold-and-pause.md
supersedes: none
---

**What.** Card TW11's review fix pass closed:
- F1 (blocking), the grantee side door: promote, approvals and procedures answer a withheld id as a missing one.
- F2 (blocking): a paused twin answers from no scope.
- F3: grants, confirm, its check, promote, approvals and a write answer a member of the scope as for a missing id, or as an outsider's write.
- F4: the receipt excuses only stale pointers and live schema SQL.
- F5: `twin_withholds` is annotated as writing; CLI errors drop "Plane.withhold:"; AGENTS.md names generator 6; the survivors are two.
F6, the preview, is skipped. One finding or decision entry per item.

**Why.** The independent review.

**Result.** The tests fail without their fixes. The ADR names the acts by id, the pause's reach and the tightened scan. The five rows are unchanged.

**Consequence.** None beyond the card.
