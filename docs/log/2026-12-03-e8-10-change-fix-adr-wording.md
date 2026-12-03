---
date: 2026-12-03
author: claude-agent
type: change
card: E8.10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/XXXX-scope-diff-as-the-timeline-at-two-points.md
  - packages/core/src/diff.ts
supersedes: none
---

**What.** Review finding E8.10-9: ADR XXXX's decision 5 and the module comment no longer say the diff decides nothing. They say it decides only what the timeline's rule already decides (membership, and which versions the read filter would show now), which records no event either, and that a diff from before the first event gives a member every readable item, as `POST /events` does.

**Why.** The membership check is a decision, as who-can-read's refusal is; the earlier wording was loose.

**Result.** Decision 3 also states the visible-event placement and the reversal refusal.

**Consequence.** The audit question, should the inspector's reads ever need recording, covers the timeline and the diff together.
