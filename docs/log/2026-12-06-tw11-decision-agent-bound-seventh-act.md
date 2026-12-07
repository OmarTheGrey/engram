---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW11
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/withhold.ts
  - packages/server/src/routes.ts
  - docs/decisions/0065-the-employee-twin-reopened.md
supersedes: none
---

**What.** Withholding and pausing are governance acts (`acts: authority`) an agent under delegated authority may make for its person, ending within 30 days and never `sensitive`; releasing and resuming are the person's only (`acts: content`), a seventh act an agent cannot finish alone (ADR 0065's amendment).

**Why.** Card TW11 asked who may lift a withhold. As card TW40 decided for opt-outs: narrowing who reads is safe to delegate; widening it again lifts a restraint the agent itself is under. The bound is a constant, as card TW40's is.

**Result.** An agent's open or sensitive withhold is refused under `engram/withhold/agent-bound`; its release and resume under `engram/withhold/owner`, in core, over HTTP with a delegate key and over MCP, whose next line names no command.

**Consequence.** Card TW5's invariant covers the acts (generator 4).
