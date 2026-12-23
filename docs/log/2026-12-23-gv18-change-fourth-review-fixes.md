---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/log/chain.ts
  - packages/server/src/disclosure.ts
  - packages/server/test/rollup-disclosure.test.ts
  - packages/mcp/test/agent.test.ts
  - packages/view/test/rolled-up.test.ts
supersedes: none
---

**What.** Fourth review fixes. Core's `shownStubReason` gives one fixed line, `SHOWN_STUB_REASON`, with no rollup number. GV31's declared list removes `rolled_up.rollup` and `rolled_up.file` from POST /explain under the option. The view's `rolledUpLine` and MCP's `memory_explain` name the file by its sha256 when the number is absent. The contract's description says so; `make api` regenerated the clients and the option's schema copy. ADR 0038's amendment and the architecture page say what a reader is shown.

**Why.** The rollup number counted other actors' reads (the finding of this date).

**Result.** New served pair on SQLite and embedded Postgres, with and without the option, and MCP and view tests under the option; the core counterexample's expected line updated.

**Consequence.** No route shows a reader a number of rollups.