---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV30
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - docs/features.md
  - docs/tasks/GV11.md
supersedes: none
---

**What.** Three ways a label is lost over the HTTP API today, run on a scratch workspace with a reader cleared to `normal` only.

**Why.** The coordinating session asked that what stays open after card GV62 be said plainly; each was run before it was written.

**Result.** A member of the team who is cleared for the item, and does not own it, updated it with a lower label: allowed, and the reader was then given it. Its owner did the same. A new item written in place of a labelled one, naming it in its lineage, held no label, and the reader was given that too. A member not cleared for the item was refused.

**Consequence.** Cards GV61 and GV11 are open for these. The pages and the ledger say so, and keep saying so when card GV62 merges.
