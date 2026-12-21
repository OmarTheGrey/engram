---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV23
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/doctor.test.ts
  - packages/cli/test/operator-key.test.ts
  - packages/cli/test/tui/screens.test.ts
  - packages/cli/test/tui/frames-surfaces.test.ts
supersedes: none
---

**What.** The fix pass's whole `@engram/cli` project run failed 34 tests in 16 files, beside `uv run pytest research/tests` and four other agents' work.

**Why.** Three causes. 30 second timeouts and unsettled TUI runs under load. `make tui-screens`'s test saw `research/engram_types` deleted mid-way by the `make api-check` this pass ran at the same time. And eight MCP screen frames, which really changed: `engram mcp` gained `--stats-reader`, so More flags counts 16, not 15.

**Result.** The frames updated (that line only); every other failed file rerun alone (the pull request's gate table gives that run).

**Consequence.** Run `make api-check` apart from the CLI suite.
