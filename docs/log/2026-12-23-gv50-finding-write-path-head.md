---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/plane/commit.ts
  - packages/core/src/plane/read.ts
supersedes: none
---

**What.** Two `logHead` functions exist: `commit.ts`'s returns a seq and leaves `withholdMarked` as the handle last read it; `read.ts`'s refreshes the mark. The write path uses the first, so a check behind the mark there must call `accessTime` first. Also, withhold events name no scope, so a move decided before a concurrent withhold on another handle is not stale at commit; only the owner can race it.

**Why.** Found when item 2's check first saw a stale mark.

**Result.** `widenedRefusal` reads the head itself.

**Consequence.** A later card may rename one of the two and give withhold events the person scope in the staleness basis.
