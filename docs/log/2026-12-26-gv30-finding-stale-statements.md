---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV30
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/compliance/README.md
  - docs/glossary.md
  - packages/mcp/README.md
  - docs/research/positioning.md
  - packages/cli/test/tool-counts.test.ts
supersedes: none
---

**What.** The record had fallen behind the code in places nothing checked. Four documents gave the MCP server's tools as 33 and 52, 62, 62 and 49, and 64; it lists 88. The compliance page said the log has no hash chain. The glossary said the loader refuses options built since. The positioning dated H1's runs to 1 December and the register's introduction to 15 December. The README listed eleven invariants of fourteen.

**Why.** Each was true when written, and no card owned the sentence afterwards.

**Result.** All corrected. The tool counts and the guard's figures are now held by tests; dates and lists of options are not.

**Consequence.** AGENTS.md's opening still presents three products. It is the operating manual, so changing that sentence is left to the lead.
