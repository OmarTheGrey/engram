---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/diff.ts
  - docs/decisions/XXXX-scope-diff-as-the-timeline-at-two-points.md
supersedes: docs/log/2026-12-03-e8-10-decision-points.md
---

**What.** A seq point is the log after that event, reported as the last event at or before it the viewer sees and judged at their highest ts; a time point is the log up to the first event the viewer sees whose running head passes it. Defaults stay a day before now and now; a time after now, a seq past the last event, or a from after to is 400.

**Why.** Review finding E8.10-1: the earlier rule read positions and clocks from every event. Only the scope's events change its items, and a member sees all of them, so the items are the same; only what the sides tell changes.

**Result.** Each side reports nothing the viewer's timeline does not show: its seq gaps already tell that other events exist, never when.

**Consequence.** An empty visible prefix is reported as seq -1, judged at now.
