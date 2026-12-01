---
date: 2026-12-01
author: claude-agent
type: decision
card: E8.8
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/E8.8.md
  - packages/core/src/plane/approvals.ts
supersedes: none
---

**What.** No route, command or tool sweeps expired requests (Plane.expireRequests); a request past its expiry shows as due, and the next approval attempt records it expired, as ADR 0053 decision 4 allows.

**Why.** The card names list, approve and reject only, and the task said to add the sweep only if the card names it.

**Result.** The queue shows due requests on every surface; the fixture's expired request was recorded by a late approval. A member who wants every due request recorded at once has no surface yet.

**Consequence.** A finding names the sweep for a later card; adding it is one route and one subcommand.
