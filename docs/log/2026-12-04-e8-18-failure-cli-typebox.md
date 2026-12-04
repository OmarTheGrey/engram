---
date: 2026-12-04
author: claude-agent
type: failure
card: E8.18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/test/mcp-server-source.test.ts
supersedes: none
---

**What.** The CLI test of an extra toolset failed to load: packages/cli has no TypeBox dependency.

**Why.** The dummy tool was built with TypeBox's Type.

**Result.** It borrows an empty object schema from the built-in tools; no dependency added.

**Consequence.** nothing beyond the fix.
