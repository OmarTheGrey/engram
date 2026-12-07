---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - packages/server/src/openapi.ts
  - packages/mcp/src/agent/profile.ts
supersedes: none
---

**What.** `UnverifiedActorError` takes a reason from a table, `UNVERIFIED` (`replay`, card E9.6; `ask`, card TW13), and a route declares the reason its 403 documents (`Route.unverified`); the MCP agent profile marks a tool `asks` as it marks one `replay`.

**Why.** The card asked that the error's message no longer name only a replay. A second hard-coded branch in `describeError` and in the dispatch was the alternative; a table keeps the replay's words byte for byte (the OpenAPI document's text for `/procedures/admit` is unchanged) and names the next reason in one place.

**Result.** 403 `unverified_actor` on `POST /twin/ask` under `--insecure-loopback`, its message "asks a person's twin, which reads as the asker and so answers only a verified asker (ADR 0063, decision 6)"; `twin_ask` answers the deny under `engram mcp --http --insecure-loopback`.

**Consequence.** None for a replay.
