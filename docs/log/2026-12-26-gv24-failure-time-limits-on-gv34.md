---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/test/noninterference.test.ts
  - test/e2e/mcp.e2e.test.ts
  - packages/cli/test/tui/twin.test.ts
  - packages/cli/test/mcp-install.test.ts
supersedes: none
---

**What.** On card GV34's head the whole runs of ui, view and mcp exit 0. Four others do not: server (one test), cli (three), make test-e2e (one of 228) and make test-invariants (four, all Postgres, in the noninterference file).

**Why.** Time limits on a machine running up to five suites; one cli case found the folder its timed-out neighbour had left.

**Result.** Alone, at unchanged limits, both cli files pass; the MCP browser file passed once and timed out once. The noninterference file, run again, passes 51 of 52: its Postgres report mode took 991 of 900 seconds at the invariants' size, having passed at the default size in the server run. Card GV32b, below this one, met the same limit and later passed alone.

**Consequence.** No limit was raised. That one case is still to be seen passing at the invariants' size on this tree.
