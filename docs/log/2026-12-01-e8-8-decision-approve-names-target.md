---
date: 2026-12-01
author: claude-agent
type: decision
card: E8.8
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/contract.ts
  - packages/cli/src/commands.ts
supersedes: none
---

**What.** Approving names the request's target (`to`, `--to`); refusing may leave it out, and Plane.refuse then takes the item's own scope's request, else its only pending one.

**Why.** Plane.promote needs a target and core offers no lookup of a request's target for approval; choosing one from the queue in a surface would be logic outside core. The queue names each target, and the TUI and the inspector pass it from the row.

**Result.** `engram review approve` without `--to` is usage (exit 2); the TUI and the inspector always send the row's target and version.

**Consequence.** If wrong, a later card adds an optional target to the approve route once core can resolve it; nothing persisted changes.
