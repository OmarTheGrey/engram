---
date: 2026-12-01
author: claude-agent
type: change
card: RD2
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - packages/server/test/leakage.test.ts
  - packages/mcp/test/leakage.test.ts
  - packages/cli/test/parity.test.ts
supersedes: none
---

**What.** The leak suites' denied-and-missing comparisons now expect no difference for explain, the read's counts or the erased id's rule; the HTTP suite also requires a write under the erased id to equal one under a held id for every probe actor but fred.

**Why.** Each pinned gap is turned into a test that it is closed.

**Result.** The read comparison is now against a workspace holding only the canaries the probe actor reaches (none, or the items a grant names it on), all four alike. HTTP: 12 passed; MCP: 8 passed; the CLI parity suite, whose check of reported reasons now reads a read's as shown, 30 passed.

**Consequence.** Only a write under a held id stays pinned (`EXPECTED_ORACLES`), 47 each for write and checkWrite.
