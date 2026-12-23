---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV49
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/snapshot-retry.test.ts
  - packages/core/test/bench/consent-counts.test.ts
  - packages/core/test/unit/plane/guard-plans.test.ts
  - packages/core/src/log/projection-verify.ts
  - packages/core/src/receipt.ts
supersedes: none
---

**What.** The merge rebased the card onto post-dogfood dc894b4dc (GV4, GV5, PC15, GV9), not PC14 as its change entry says.

**Why.** Conflicts: GUARD_PATH and its tables (both sides' statements kept); projection verify's header and AGENTS.md's projection line (GV5's text index kept with the card's in-memory copy and lock-free snapshot); receipt.ts (GV9's labelled limit and the card's facet limit, both kept); the offboarding count, now 70 (GV4, GV5 and GV9 made 69, the card adds its digest key lookup).

**Result.** One test needed more than a merge: card GV4 moved a read's two looks into the principal snapshot (principal.ts, on REACH_KEY_SQL), so snapshot-retry.test.ts, hooking the last seq only, saw no commit. It now drives both paths, the snapshot (three looks) and IndexedReach with it off (four), on both backends: 8 tests pass. No product logic changed.

**Consequence.** Every gate was rerun on the rebased head.