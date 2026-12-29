---
date: 2026-12-29
author: claude-orchestrator
type: change
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/long-work.ts
  - packages/core/src/progress.ts
  - packages/cli/src/telling.ts
  - packages/cli/test/telling.test.ts
supersedes: none
---

**What.** A command that goes over a long log says on stderr what it does before it starts, and then how far it is, after one second and then ever less often. An MCP call whose client gave a progress token is told the same by notifications.

**Why.** Sixty one rows of the baseline gave no output for over half a second, some for minutes.

**Result.** One helper serves the checks, the cuts, the rebuild, the audit commands, the receipt, an erasure, a lint, an export and an import. It says nothing below 20,000 events, and nothing in an answer or in JSON output.

**Consequence.** The migrations that announce themselves use the same file. Over HTTP an MCP client gets the first line at once and the rest when the call lets the process turn.
