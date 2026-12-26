---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/keys.ts
  - packages/server/src/workspace.ts
  - packages/server/src/guard-stats.ts
  - packages/cli/src/mcp.ts
supersedes: none
---

**What.** The card was rebased onto cards GV53, GV55, GV22 and PC17. Where both sides changed one place, both are kept: the key store takes GV22's wrong-key limits and this card's stamp taken before the load, and a changed file first forgets the keys that failed and then tells the membership watch; the workspace states the durability mode and its governance; the statistics' notes count GV22's refusals and this card's policy change.

**Why.** The cards merge one after another, and their gates run early on the stacked tree.

**Result.** A guard that admission control refuses runs no handler, so it does not use up the mark of a changed policy: the first guard decided does.

**Consequence.** The API files, the terminal frames and the pages come from their make targets.
