---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/findings.ts
  - packages/core/src/plane/write.ts
  - docs/tasks/backlog.md
supersedes: none
---

**What.** Resolve's retire is a write of the item's next version with status `retired`, through Plane.write, not a new Plane.retire.

**Why.** No Plane call retires one active item on a member's word (retain retires only what expired or is over budget; refuse only a held candidate); the write path is the existing governed one, and a new retire power needs its own ADR and invariant.

**Result.** The gate decides it and one write event records it; the read filter stops returning the item. Cost: the plane records the resolver as the retired version's provenance actor, kind user (ADR 0004, D4), and a written retire does not count for the retired-content rule (P4-3).

**Consequence.** Backlog row "A retire that keeps provenance".
