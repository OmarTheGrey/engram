---
date: 2026-12-01
author: claude-agent
type: finding
card: E8.8
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/approvals.ts
supersedes: none
---

**What.** Plane.expireRequests has no surface after this card.

**Why.** The card did not name it (decision `decision-no-sweep-surface`).

**Result.** Expiry is recorded only by an approval attempted after it.

**Consequence.** A later card can add `POST /approvals/expire` and `engram review expire --scope`, as `retain` is offered.
