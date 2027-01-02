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
  - packages/ui/src/EventTable.tsx
  - test/e2e/log-pages.e2e.test.ts
supersedes: none
---

**What.** A log that fitted one page, shown newest first, outgrew it. After Refresh the table still said newest first and began at the oldest event; the newest were missing.

**Why.** A table that holds every event orders them itself and told nobody, so the refresh asked for the oldest page.

**Result.** Found by the review. The table now says how it stands, and a refresh asks for that: the newest page, or every event where another column's order or a filter by whose act needs them.

**Consequence.** A browser test does the sequence. The End key was also tried in Chromium on a log of more than 10,100 events.
