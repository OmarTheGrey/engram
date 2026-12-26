---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV36
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/XXXX-the-gateway.md
  - packages/gateway/src/guard.ts
supersedes: none
---

**What.** ADR XXXX: the gateway asks the guard by calling the server's own app in process, not `Plane.guard`.

**Why.** The binding of the actor, the attestation, the audience and admission control would otherwise be written twice.

**Result.** The gateway holds an app it serves to no one, and reads one route's answer. The dependency runs gateway to server to core.

**Consequence.** What a later card adds to `POST /guard` on the served path reaches the gateway without a change to it. Served events carry the surface `http`, so the log does not tell the two apart.
