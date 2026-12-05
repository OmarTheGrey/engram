---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW40
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/consent.test.ts
supersedes: none
---

**What.** The review's F1 (blocking): `memory_consent_withdraw`'s refusal handed the agent the command `engram consent withdraw <id>` in its next line, a way round for an agent with a shell.

**Why.** An opt-out restrains the agent; ADR 0065's acts an agent cannot finish alone are answered with no command to copy.

**Result.** The next line now reads: only your person lifts an opt-out, by their own act; tell them it holds, leave it to them, and do not write what it covers meanwhile. The test asserts the line holds no `engram `, no `--as`, no `consent withdraw` and no backtick, and that the agent's seen mark is refused the same way. ADR 0052's amendment no longer says the next line names the person's command.

**Consequence.** Closed.
