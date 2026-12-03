---
date: 2026-12-03
author: claude-agent
type: decision
card: E9.6
chapter: design
pillar: distill
hypothesis: none
evidence:
  - packages/server/src/routes.ts
  - docs/decisions/0046-replay-validation-source.md
supersedes: none
---

**What.** `POST /procedures/admit` takes a replay only from a credential's actor or the in-process client; under `--insecure-loopback` it is 403 `unverified_actor` before the plane is called. A dated amendment to ADR 0046 records it.

**Why.** ADR 0046, decision 7, kept replays off every surface until verified actors existed (card E8.12 built them); under the waiver an actor's user source is only asserted, which decision 4 relies on.

**Result.** Listing and checking stay open under the waiver; MCP, the CLI and pi carry no replay.

**Consequence.** An operator serving with `--insecure-loopback` admits procedures in process or serves with `--keys`. If the lead prefers the waiver to cover it, the guard is one line.
