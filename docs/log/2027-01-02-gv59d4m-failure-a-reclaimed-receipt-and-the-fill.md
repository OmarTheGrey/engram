---
date: 2027-01-02
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/erase.ts
  - packages/cli/test/erase.test.ts
supersedes: none
---

**What.** `engram erase --reclaim` on an older log left its totals to be filled by whoever opened it next, and the receipt then read unchecked.

**Why.** A total that grows takes a longer row, and the old one's bytes stay in the page. They hold no one's words, but the receipt's check cannot know that.

**Result.** The erasure now fills what the tables lack, the approval queue's too, before it compacts the file, as it does for a store's marks. The test failed before and passes now. The four tables are in the residue scan's projections, and hold none of the erased words.

**Consequence.** On a log of some size a reclaimed receipt still reads unchecked whatever is filled, which is card GV75's.
