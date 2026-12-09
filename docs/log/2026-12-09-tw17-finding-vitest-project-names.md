---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW17
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - vitest.config.ts
supersedes: none
---

**What.** Vitest's project names are `@engram/<package>` (and `scripts`), not the folder names the brief's examples suggest.

**Why.** `--project core` matches nothing and runs no test, which reads as a pass unless the count is checked.

**Result.** Every gate of this card names `@engram/core`, `@engram/server`, `@engram/mcp`, `@engram/cli`, `@engram/pi-extension`, `@engram/pi-package`, `@engram/ui`, `@engram/view`, `@engram/tag` and `scripts`, and its counts are read.

**Consequence.** None.
