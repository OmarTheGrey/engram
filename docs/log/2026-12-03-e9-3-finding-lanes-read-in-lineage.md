---
date: 2026-12-03
author: claude-agent
type: finding
card: E9.3
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - test/e2e/knowledge.e2e.test.ts
  - packages/ui/src/data.ts
supersedes: none
---

**What.** The inspector's own lanes read, made as the viewer when a page opens, is a read event and so appears in the lineage panel among the viewer's reads.

**Why.** The lanes are a Plane.read as the viewer (cards E8.5 and E8.6); the lineage lists every read of the viewer that returned the item.

**Result.** In Chromium, dana's lineage lists the fixture's read and the lanes read; the e2e test asserts the list equals the log's reads by dana whose answer holds the item.

**Consequence.** Correct as recorded; a reader of the panel should know opening the inspector reads.
