---
date: 2027-01-02
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV59.md
  - packages/ui/src/Decisions.tsx
  - test/e2e/log-pages.e2e.test.ts
supersedes: none
---

**What.** The console's overview, decisions and log pages in Chromium, on a copy of the baseline's middle world (10,000 items, 100,000 events, SQLite, no store), before this step (480dbc724) and with it, in turn.

**Why.** The targets are 0.2 s for the overview and the decisions, and 0.5 s for the log's first events.

**Result.** Medians. Opened from another page: 1,109, 989 and 2,003 ms before; 61, 92 and 111 ms with it. Opened first in a new browser: 1,772, 1,339 and 2,106 ms before; 208, 242 and 273 ms with it, and 171, 197 and 217 in a quieter hour. The server answers each call in 5 to 20 ms, where it took 0.9 s. The decisions page now asks once for its rows and its counts.

**Consequence.** What is left of a first visit is the browser loading the console, which is part e's.
