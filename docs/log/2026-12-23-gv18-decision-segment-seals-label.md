---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/segment.ts
  - packages/core/test/unit/log/segment-label.test.ts
  - docs/log/2026-12-23-gv9-decision-label-not-sealed.md
supersedes: none
---

**What.** A content segment seals an item's label (`sensitivity`, `category`, each where held) in the file under the person scope's data key, as it seals the provenance. The merge step's one change of logic beyond the mechanical.

**Why.** Card GV9 made the label a part an erasure drops, held in plain in the log. Merged as it stood, a seal under shred would copy it in plain into a file no erasure rewrites, against the seal's rule. GV9 left it unsealed in the log because the items index holds it anyway; a segment file holds no index.

**Result.** New test, red first, on both backends: the label sealed and listed in `sealed`, a role scope's label kept, the file verifying alone and against the log, neither part opening after the shred. The leaf commits to the label by salted commitment, so no chain hash moves.

**Consequence.** Registered bytes unchanged.
