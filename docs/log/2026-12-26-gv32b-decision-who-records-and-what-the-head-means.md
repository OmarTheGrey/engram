---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV32b
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
  - packages/server/src/routes.ts
  - packages/mcp/src/agent/tools.ts
  - packages/cli/test/policy-history.test.ts
supersedes: docs/log/2026-12-25-gv32b-decision-which-workspaces.md
---

**What.** Amends which workspaces record. Governed as before: the plane commands, `engram erase`, `serve` and `mcp`. A plane command that writes nothing stamps but records no policy change; the next governed open that appends does. `engram mcp` records at its start, as its session can write. The head is worded the last recorded policy, never the policy in force, and the MCP tool's field is `last_recorded`; when the reader's policy differs, a note gives an auditor both sha256s.

**Why.** An audit read must not change what it reads. The log knows only what an open last recorded.

**Result.** A command given another `--policy` still records a change when it appends: its event was decided under that policy.

**Consequence.** The log commands, the hook and the pi package stay ungoverned: they change no byte unasked, or open a log beside another process under their own default policy.
