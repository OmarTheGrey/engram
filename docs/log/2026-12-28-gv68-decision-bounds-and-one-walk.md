---
date: 2026-12-28
author: claude-orchestrator
type: decision
card: GV68
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/run.ts
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
supersedes: none
---

**What.** A file holds at most 50,000 entries and 2^26 characters of JSON. A run walks the whole log before its first part and before its last commits, and carries its first walk between.

**Why.** Two whole walks a part, as one cut made, would grow with the square of the log. A part instead checks what was appended since, and its own range between two hashes the walk computed.

**Result.** On the scale log a rollup's file reaches the characters first, at about 30,000 read events; a cut's process stays under a gigabyte. 200,000 events roll up in 29 s and a million in 139 s.

**Consequence.** A row changed in the database between two parts, outside the range read again, is found by the last walk, not the next part. No checkpoint signs it.
