---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/view/src/view.ts
  - packages/server/src/routes.ts
  - packages/server/src/openapi.ts
  - packages/cli/src/mcp.ts
supersedes: none
---
**What.** Under the option the served surfaces broke: attestations keyed by seq gave every event the last event's whose-act badge (inspector, `engram events --attestations`), the terminal interface paged with `after: last.seq` and got 400, findings sorted on an absent seq, `memory_events` could not page, answers broke their OpenAPI schemas, and `engram mcp` could not take the option.

**Why.** Every consumer assumed a seq; the contract named one shape.

**Result.** Attestations join on the event id; the events routes take `after_id` and `event_ids`; the TUI, `engram events --after-id` and `memory_events` (`next_after_id`) page with them; findings sort by time then id; each changing route names its answer under the option (`x-engram-noninterference`); `engram mcp --noninterference` works over stdio and `--http`. Each surface is tested with the option on. What still fails is listed in ADR 0047's amendment, the doctor and AGENTS.md.

**Consequence.** None beyond these files.
