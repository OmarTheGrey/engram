---
date: 2026-12-26
author: claude-orchestrator
type: change
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/console/Time.tsx
  - packages/view/src/words.ts
  - test/e2e/times.e2e.test.ts
  - docs/design/govern-console.md
  - docs/tasks/GV24b.md
supersedes: none
---

**What.** Every page of the console draws a time as a person writes it, with UTC said beside it or in the column's head, and the exact value in its datetime and title. The Workspace's two profile controls say what each does. The event table's heads and filters start with a capital, as the other tables' do.

**Why.** The orchestrator's look at the pictures: earlier pages still showed raw ISO times.

**Result.** The new browser test failed on the earlier pages, then passed. It leaves out recorded reasons and a field's hint. At a phone's width it found two tables whose head, with the zone, is hidden: their times now say UTC themselves. Ten assertions that pinned raw times now pin the human ones.

**Consequence.** Card GV24b loses its item on times, and puts the item's words, with their privacy decision, first in the queue.
