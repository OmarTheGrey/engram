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
  - packages/cli/test/mcp-install-review.test.ts
supersedes: none
---

**What.** The rules block and the Codex table were spliced by lines rejoined with one line ending, so a file with mixed or CRLF endings had bytes changed outside the installer's own text.

**Why.** Review, M2: the installer promises never to change a byte outside its own text.

**Result.** Both now splice by offsets, keeping every line ending outside; the installer's own text takes the file's first line ending. A look-alike begin line (`<!-- engram:begin custom -->`) is refused rather than overwritten. A JSON file's byte order mark is read and kept. Tests fail on the earlier code.

**Consequence.** None beyond the tests.
