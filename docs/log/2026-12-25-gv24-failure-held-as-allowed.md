---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/view/src/govern.ts
  - packages/ui/src/Overview.tsx
  - packages/ui/src/Decisions.tsx
  - packages/view/test/govern.test.ts
supersedes: none
---

**What.** Writes held for review were counted and drawn as allowed in the overview's share, both pages' bars and the chart over time, beside a figure that said they were held.

**Why.** A held write's event says allow, since it let the write in as a candidate. One figure asked the queue which writes it held; every other count read the event alone.

**Result.** One tally of four outcomes, allowed, held, asked and denied, serves every count and mark on both pages. Without the queue's answer the pages say held writes are not told apart.

**Consequence.** The event log page draws each event as recorded and says that a held write reads allow there.
