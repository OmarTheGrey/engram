---
date: 2026-12-03
author: claude-agent
type: finding
card: E8.10
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/backlog.md
  - packages/server/src/routes.ts
supersedes: none
---

**What.** The scope diff has an HTTP route and an inspector screen, but no CLI command and no TUI screen.

**Why.** The round's addendum keeps the TUI out unless the card names it; card E8.10 names the inspector.

**Result.** A backlog row asks for `engram diff --scope <scope> [--from] [--to]` in the registry, one client call, and a TUI rendering reached from the palette, with frames and parity tests.

**Consequence.** Until then the CLI's parity suite does not compare the diff across surfaces; the HTTP leak suite probes it.
