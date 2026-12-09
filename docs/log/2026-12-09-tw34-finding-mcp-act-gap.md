---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW34
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/attestations.ts
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/test/auth.test.ts
supersedes: none
---

**What.** Before the fix pass, no MCP session could see `act`. `memory_events` with `attested:true` asks `POST /events/attestations` as the session's content actor, whose source is `model`, and the projection set `verified = credentials !== false && viewer.source !== "model"` and showed `act` only when verified.

**Why.** The review's narrowing (S1) gated `act` with the credential's identifiers, and the MCP's only reader of the timeline is model-sourced by design (ADR 0060 decision 4). No test read `act` back over the MCP, so the gap passed every gate.

**Result.** Closed by the `acts` flag; the MCP test now writes over `engram mcp --http` with a JWT naming an agent and reads the act back through `memory_events`, issuer and subject still null.

**Consequence.** A field a surface adds is read back over the MCP in its own test.
