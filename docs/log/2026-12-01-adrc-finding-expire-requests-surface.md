---
date: 2026-12-01
author: claude-agent
type: finding
card: ADRC
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/approvals.ts
  - docs/log/2026-12-01-e8-8-decision-no-sweep-surface.md
  - docs/decisions/0053-approval-queue-as-a-projection.md
supersedes: none
---

**What.** No surface calls `Plane.expireRequests`.

**Why.** ADR 0053 says card E8.8 builds the surfaces on it; card E8.8 decided not to.

**Result.** A due request is recorded as expired only by a late approval attempt.

**Consequence.** A follow-up of card E8.8, and an ADR 0053 amendment with it (backlog, card ADRC section).
