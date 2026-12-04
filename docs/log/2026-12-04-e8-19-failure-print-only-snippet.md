---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp-install.ts
  - packages/cli/test/mcp-install.test.ts
supersedes: none
---

**What.** The Windsurf, generic and Claude Code user cases first printed no entry: the report showed the snippet only when a file was named for printing.

**Why.** Those harnesses have no file the installer edits and none it names, so no change carried the print action.

**Result.** Fixed: the report prints the entry whenever no server entry was written; the three tests pass.

**Consequence.** Every print-only path ends with the entry to paste.
