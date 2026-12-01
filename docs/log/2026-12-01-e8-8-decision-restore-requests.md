---
date: 2026-12-01
author: claude-agent
type: decision
card: E8.8
chapter: design
pillar: distill
hypothesis: none
evidence:
  - packages/cli/src/format.ts
  - packages/ui/src/Queue.tsx
supersedes: none
---

**What.** A drift restore's request (card D4) is listed with its route and expiry on every surface, may be refused, and is not offered for approval: it is approved by presenting the replay again (Plane.revalidate with review), which no surface offers yet.

**Why.** Approve is promote with review; a restore needs the replay, which the queue does not hold.

**Result.** The CLI and the TUI say how it is approved; the inspector offers no buttons on it.

**Consequence.** A later card with a revalidate route can offer it.
