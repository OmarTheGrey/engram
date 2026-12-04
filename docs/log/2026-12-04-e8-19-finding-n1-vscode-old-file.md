---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp-install.ts
  - packages/cli/test/mcp-install-review2.test.ts
supersedes: none
---

**What.** A `.vscode/mcp.json` with comments, or reached through a link, made every VS Code install refuse, though the installer only ever updates that file when it holds an engram entry of its own.

**Why.** The check that looks for such an entry read the file with the write path's refusals; found by the second review of 2026-12-04 (N1).

**Result.** The file is now left as it is with a note when it is a link, does not parse, or holds no entry of the installer's; `.mcp.json` takes the entry either way. Two tests fail on the earlier code.

**Consequence.** None beyond the tests.
