---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV61
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV61.md
supersedes: none
---

**What.** Design B on the guard's path, on throwaway commit 0b1a01a6e, SQLite and Postgres.

**Why.** A set of demands on each item must not turn the guard's seeks into scans, or show by its work that a hidden set exists.

**Result.** Every plan stays a seek. A guard ran 23 statements cold and 21 warm throughout, and read 730, 742 and 926 rows cold with 1, 4 and 16 categories (4, 16 and 200 sets). Adding 200 sets hidden from the asker changed neither number. SQL admitted what the pure rule clears on random sets. Postgres bounds an index key at about 2,704 bytes, so the set is hashed in the partition's name. 48 tests passed.

**Consequence.** Each set the asker may read costs one more partition a word. Time was not measured. The counts are the proof's, not a result to cite; card GV61 repeats them as tests.
