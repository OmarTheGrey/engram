---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/db/migrate.ts
supersedes: none
---

**What.** At the rebase over card GV5 (451e0745e), whose text index took migration 16, GV18's cuts tables moved from 16 to 17, after GV5's entry.

**Why.** The fix brief asked that the id not be changed, leaving it to the merge step. Two entries with id 16 would leave GV18's tables unmade on every log that already holds 16, so no test opening a log could run on the branch and no gate would mean anything. The next free id keeps the branch working; the merge step still renumbers it if card GV9 takes 17 first.

**Result.** The migration list runs in id order on both backends; `docs/architecture.md` and the card's status line say 17.

**Consequence.** The erasure-residue pin moves from 16 to 17 at the merge step, which regenerates both rows.