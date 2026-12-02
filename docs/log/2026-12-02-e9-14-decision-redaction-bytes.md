---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/log/sqlite-bytes.ts
  - research/results/h3-erasure-residue.json
supersedes: docs/log/2026-12-01-e9-14-decision-verdicts.md
---

**What.** Settled, for E9.14-5: under redaction the bytes check lowers the verdict as under shred; it passes on SQLite only when the file has no slack and the WAL is empty, and never on Postgres.

**Why.** Valid under redaction stood against the repo's own residue row. The verdict rule changes: what no check reaches still does not lower the verdict, but the log's bytes are now checked.

**Result.** The check is structural: it proves no slack where SQLite leaves freed bytes, not the absence of a canary, which the receipt cannot hold. A probe found both agree before and after reclaiming.

**Consequence.** Postgres receipts are unchecked under either mode.
