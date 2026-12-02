---
date: 2026-12-02
author: claude-agent
type: finding
card: TUI-W
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tui/asks.ts
  - packages/cli/src/tui/screens/review.ts
supersedes: none
---

**What.** Before this card, refusing a request from the approval queue showed the retention sweep's dialog first ("Sweeps the scope's retention ... every item past its ttl is retired"), then the queue's own sentence.

**Why.** `review reject` registers `writes` retire, and the dialog was chosen by `writes` alone; the queue appended its words as extra lines.

**Result.** Its words are now the command's own in `asks.ts`, for the queue, the palette's form and line mode alike; `approvals.test.ts` still passes on the queue's sentence.

**Consequence.** A command whose `writes` kind is shared with another of different meaning gets its own case in `ownConfirmation`.
