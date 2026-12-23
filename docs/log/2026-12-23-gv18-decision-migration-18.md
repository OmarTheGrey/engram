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
  - packages/core/test/db/schema-v2.test.ts
  - docs/architecture.md
  - docs/tasks/GV18.md
  - research/tests/test_h3_erasure_residue.py
supersedes: docs/log/2026-12-23-gv18-decision-migration-17.md
---

**What.** At the merge step's rebase over origin/post-dogfood 3d33180bf, GV18's cuts tables (`rollups`, `segments`) are migration 18, after card GV9's label columns, which took 17.

**Why.** Two entries with id 17 would leave one card's tables unmade on every log that already holds 17. The earlier entry kept 17 and left the renumbering to this step.

**Result.** The list runs 1 to 18 in id order on both backends. GV9's test that took its label migration to be the last now finds it by id and name. `docs/architecture.md`, the card's status line and PR.md say 18; the residue pin moves to 18 with both rows regenerated.

**Consequence.** The next free migration id is 19.
