---
date: 2026-12-01
author: claude-agent
type: finding
card: E9.14
chapter: discussion
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/registry.ts
  - packages/cli/test/registry.test.ts
supersedes: none
---

**What.** HELP's line naming the commands that are not one API call (doctor, serve, mcp, hook, key, log and import) omits audit, erase and verify-receipt.

**Why.** Seen while wiring the help sections.

**Result.** The line is one of main's, kept byte for byte by the registry test; each command's own section says on this machine only.

**Consequence.** The final TUI card or a help card can rewrite it.
