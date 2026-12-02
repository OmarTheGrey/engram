---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
  - packages/cli/src/registry.ts
supersedes: none
---

**What.** `engram erase` runs in process only, never --server, in a module of its own (`erase.ts`) rather than `commands.ts`.

**Why.** Offboarding has no route; the card's file list names `commands.ts`, where client commands live.

**Result.** A route needs `make api`, which the card does not run. Like `audit.ts`, the commands open the log themselves; `commands.ts` is untouched. The registry's HELP section says on this machine only.

**Consequence.** Served surfaces cannot erase: a finding.
