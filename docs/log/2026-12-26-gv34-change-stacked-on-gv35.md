---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV34
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/items.ts
  - packages/core/src/plane/read.ts
  - packages/server/src/routes.ts
  - packages/server/src/keys.ts
supersedes: none
---

**What.** The card was rebased onto cards GV53, GV55, GV22, PC17, GV32b and GV35. Four places hold both sides by hand: the test-only oracle reach withholds the items above clearance from its contents and hashes (GV53) with or without an audience; the text index is asked nothing for a wordless question (GV35), else about the scopes and partitions every recipient reads; `POST /guard` resolves its audience after admission control lets it in and still takes the wait off its deadline (GV22); the key store resolves an audience and tells the membership watch (GV32b).

**Why.** The cards merge one after another, and their gates run early on the stacked tree.

**Result.** An audience resolves inside a guard's own turn, so an asker past its rate learns nothing of any id.

**Consequence.** Three rows move with it. gv-ablations was rerun by its script on this code; gv-rls-baseline was rerun on card GV21's tree above it, with the same bytes; h1-leakage is told in gv34-measurement-leakage-stacked.
