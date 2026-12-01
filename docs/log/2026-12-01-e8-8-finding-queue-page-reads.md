---
date: 2026-12-01
author: claude-agent
type: finding
card: E8.8
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/App.tsx
  - test/e2e/approvals.e2e.test.ts
supersedes: none
---

**What.** Opening the inspector at `#/queue` still runs the workspace's inspection, a read and the events call, so loading the queue page appends a read event (review finding E8.8-6).

**Why.** The queue's own calls append nothing, but the inspect effect runs for every page, as it did on main before this card.

**Result.** The e2e test counts events only after the page loaded, so its line that the queue's reads append nothing is true of the queue's calls alone.

**Consequence.** Unchanged here; a later inspector card may skip the inspection while the hash is `#/queue`.
