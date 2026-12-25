---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV32b
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/commands.ts
  - packages/cli/src/erase.ts
  - packages/cli/src/mcp.ts
  - packages/cli/src/hook.ts
supersedes: none
---

**What.** Governed: every plane command, `engram erase`, `engram serve` and `engram mcp`. Not governed: the log commands, the PreToolUse hook, the pi package and any library caller that does not ask. `engram mcp --http` with credentials watches its key and subjects files as `engram serve` does.

**Why.** A log command must change no byte it was not asked to. The hook and the pi package open a log beside another process, often with their own default policy, so each launch would record a policy change and the next command would record it back. An erasure is the decision an auditor most needs tied to its policy.

**Result.** `packages/cli/test/policy-history.test.ts` covers the erase and the MCP transport.

**Consequence.** A hook's recorded block and a pi session's events name no sha256. A command run with another `--policy` over a shared log records a change, truthfully.
