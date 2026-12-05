---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW9
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/twin.ts
  - packages/pi-package/src/interview.ts
supersedes: none
---

**What.** The review established that a terminal command cannot tell a person from an agent with a shell.

**Why.** `engram twin interview --question --answer` in process is recorded exactly like typing: unattested, shown as "you, unverified".

**Result.** An agent with a shell, pi's bash tool included, can record answers as the person's; and a client driving pi in RPC mode fills `/engram-interview`'s dialogs. The MCP tool and prompt and the pi template now name no command for the agent to run.

**Consequence.** A known limit of any terminal command, stated; verified actors (ADR 0042) are the fix where it matters. Backlog row.
