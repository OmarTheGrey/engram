---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.18
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/lint/det.ts
  - packages/mcp/src/agent/tools.ts
supersedes: none
---

**What.** A memory_write whose ref names a memory item would be flagged by the source-changed lint.

**Why.** The lint reads provenance.ref as an item id when one matches and compares that item's hash with the written item's, which is of its own scope and content.

**Result.** The tool describes ref as an outside source and offers supersedes for a replaced item.

**Consequence.** Backlog row "A ref that names a memory item".
