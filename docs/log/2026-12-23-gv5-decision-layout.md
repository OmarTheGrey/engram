---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV5
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/text-index.ts
  - packages/core/src/db/migrate.ts
  - packages/core/test/unit/plane/text-index.test.ts
supersedes: none
---

**What.** One index table, partitioned by prefixing every word with the hex of its scope and the letter x (`team:core`'s `release` is `7465616d3a636f7265xrelease`). SQLite: a contentless FTS5 table with deletes and secure-delete on, under the `ascii` tokenizer. Postgres: a posting table keyed by (posting, item), not a `tsvector` under GIN. The plane tokenises; neither database does.

**Why.** A prefixed word lists exactly that scope's items, the postings a table per scope would hold, without DDL inside an append or a union per question; the card's postings test shows the reads equal with and without unreached scopes. GIN was planned as a scan below some tens of thousands of rows (failure entry of today). One tokeniser gives both backends the same postings and the same candidates, which the golden file checks.

**Result.** Reasoned, not timed: no latency measurement this round.

**Consequence.** Card GV10 adds level and category to the prefix.
