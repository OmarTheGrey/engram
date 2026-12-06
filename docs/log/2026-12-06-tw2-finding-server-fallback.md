---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW2
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/mcp.ts
  - docs/decisions/0042-verified-actors.md
supersedes: none
---

**What.** Over `--server` with credentials, `engram mcp`'s default delegated authority holds only when `ENGRAM_AUTHORITY_TOKEN` is set.

**Why.** The review of card TW2 found that AM22 and AM24 called delegated authority the default over `--server` without the condition.

**Result.** `packages/cli/src/mcp.ts` lines 239 to 251: with a credentialed server and no authority token, an explicit `--authority delegated` is a usage error, and the default sets `authority = "model"` and says so on stderr. Every governance call is then the agent's with source `model`, so `memory_grants`, `memory_promote` and `memory_approve` are the plane's deny (`engram/grant/source`, `engram/promote/reviewer`). Under the loopback waiver no token is needed: the delegation header marks the calls. The amendments now state both cases.

**Consequence.** None in code; the ADR text matches the launch.
