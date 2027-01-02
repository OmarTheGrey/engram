---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/timeline-pages.ts
  - packages/ui/src/govern-data.ts
  - packages/ui/test/timeline-pages.test.ts
supersedes: none
---

**What.** On a log where the viewer sees more than 10,000 events, the console's event log became an error once the rest was loaded: by the End key, another column's order, a filter by whose act it was, or a refresh after a thousand rows.

**Why.** It asked whose act each event was by naming every one. The server takes 10,000 ids and a body of 1 MiB.

**Result.** Found by the review. The whole log is now asked about without naming any event, and a page names its own. Looking events up by id goes a thousand at a time. When whose act they were cannot be asked, the events stay and the page says so; before, that failure hid them.

**Consequence.** A test holds a server that refuses what the real one refuses, at 10,001 events. The browser test's log was shorter than the limit.
