---
date: 2026-12-25
author: claude-orchestrator
type: change
card: GV10
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/read-reason.ts
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/guard.ts
  - packages/server/src/routes.ts
  - research/results/MANIFEST.md
supersedes: none
---

**What.** Rebased on card GV7 (#369, the deadline). The branch's later commits were squashed into one first, so 25 conflicted files were resolved once. The read reason keeps GV7's deadline clause and ends with the purpose clause, read back as the pattern's 24th group; `resolvePrincipal` and `reachOf` take the clearance, then GV7's time left; the guard refuses an audience only; a guard on the text index passes GV7's fetch times and admission with the clearance; explain-absent takes GV7's guard option and the purpose together. The h1-leakage row names the rebased commit.

**Why.** Base moved while the fix pass ran.

**Result.** Core, server, mcp, cli, kit and scripts projects pass; `make test-invariants`, with GV7's thirteenth property, passes in its three parts on both backends; the leakage script reproduces its sha256 (dd45dac9).

**Consequence.** None beyond the merge.
