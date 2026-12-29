---
date: 2026-12-28
author: claude-orchestrator
type: finding
card: GV59
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/hits.ts
  - docs/decisions/0076-a-guard-asks-its-reach-about-its-hits.md
supersedes: none
---

**What.** Many items granted to one asker are the guard's slow case, and stay so.

**Why.** The index's postings are kept by scope and label, not by who was granted what, so each granted item is visited.

**Result.** Medians on SQLite for a repeated question, nothing written between, before the card and after: 1,000 granted items 5.4 and 5.4 ms; 3,000 ended grants 11.4 and 11.4; 10,000 granted items 41.5 and 42.8, or 27.3 under a deadline of 50 ms, which cuts it and says so. When all 1,000 match, 10.1 and 17.0, since every body is opened. Taken on a PC in use, script uncommitted; Postgres not measured.

**Consequence.** The aim, no slower at 1,000, was met but for the last case, and is missed by a millisecond since withholds are read once: 7.5 against 6.4. A posting for each grant's holder would fix it, by a migration.
