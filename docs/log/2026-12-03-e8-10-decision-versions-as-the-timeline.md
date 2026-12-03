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
  - packages/core/src/visible.ts
  - packages/core/test/property/diff.test.ts
supersedes: none
---

**What.** A version is shown only when the timeline would show it now (`itemVisibleTo`), through `disclosedItem`; otherwise its side is listed as withheld. A removed item closed now shows its id and cause only; a changed item lists its differing fields only when both versions are shown.

**Why.** The timeline withholds an event's item unless the read filter returns it now (finding R3-4), so a retired item's content is shown on no surface. Showing it in a diff would widen that rule for one surface; the property test checks every shown version is an item the timeline shows.

**Result.** An erased item is removed with cause `erased`, its versions the log's redacted copies. A cause names the stage, never an instant, as explain-absent tells a member.

**Consequence.** Removed content is not shown; a backlog row asks whether R3-4 should change for both surfaces.
