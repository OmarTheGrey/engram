---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/cli/src/tools/workspace.ts
  - packages/cli/test/mcp-cli-tools.test.ts
supersedes: none
---

**What.** The CLI tools are listed after the built-in ones in toolsets `data` (import, the subject export, erase), `keys`, `machine` (doctor, discover, hook install) and the built-in `audit` (log verify and checkpoint, the audit report, its verification, the record of processing, verify-receipt). Each description is at most 300 characters and names only tools of its own toolset or core; the 18 together stay under 4,500 characters.

**Why.** ADR 0060 keeps a listing small enough for clients with tool budgets and lets `--toolsets` trim it; a description naming a tool the session may not list misleads an agent.

**Result.** Tests hold the limits and `--toolsets keys`.

**Consequence.** The audit toolset now carries the CLI's audit tools too.
