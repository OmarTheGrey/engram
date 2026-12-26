---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/view/src/words.ts
  - packages/ui/src/EventTable.tsx
  - packages/ui/src/Decisions.tsx
  - test/e2e/govern-recheck.e2e.test.ts
supersedes: none
---

**What.** The console took card numbers out of recorded reasons. A reviewer's own words, refused (card V1234), were drawn without them, under a note saying each event is as the log keeps it.

**Why.** The rule that no page names a card was applied to every text a page draws. A recorded reason is evidence and may hold someone's own words, which no rule about the console's style may change.

**Result.** Recorded reasons are drawn as recorded everywhere: the event table, Decisions and every act's outcome. Plain words are for a server's refusals and notes alone, and leave alone what those quote.

**Consequence.** A reason that core itself writes with a card's number shows it.
