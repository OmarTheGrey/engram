---
date: 2026-12-29
author: claude-orchestrator
type: finding
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/property/timeline-tables.test.ts
  - packages/core/src/db/stored-json.ts
supersedes: none
---

**What.** A count cannot be judged on the true record afterwards, as a page can.

**Why.** Two actors that differ by a lone surrogate are one key of a total, a rule with a backslash reads back changed from Postgres' stored form, and Postgres refuses a NUL.

**Result.** An asker, a filter or a counted row that holds such a character is answered from the events alone. Before that, a rule with a NUL would have made an append fail on Postgres. A test holds five such actors, five such rules and an item nested past SQLite's reader to the whole log's answer.

**Consequence.** One such event in a scope makes its members' counts slow, not wrong. No rule or id Engram itself makes holds one.
