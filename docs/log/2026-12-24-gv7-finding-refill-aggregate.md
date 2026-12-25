---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV7
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
supersedes: none
---

**What.** Two costs of the fetch on the text index, from the review. First, items past a rule's ttl but active by their columns are not swept on the guard path, so indexCandidates' refill loop runs the whole posting aggregate again, about log2(n) times. Second, fetchIndexed groups every posting of the question's words before its ORDER BY and LIMIT, so the deadline's limit M cuts the rows returned and the filter's work but not the rows the statement reads.

**Why.** The rule's ttl is decided in JavaScript, and SQL grouping precedes the limit.

**Result.** Not changed here. A rule's ttl could be judged in SQL by a CASE over the policy's retention rows by scope level and class; a bounded read of postings would need a top-k plan per word.

**Consequence.** Card GV2's cells measure both; a follow-up card may take the CASE.
