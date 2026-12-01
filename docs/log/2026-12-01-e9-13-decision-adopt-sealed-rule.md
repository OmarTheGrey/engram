---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.13
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
supersedes: none
---

**What.** A sealed record that does not open is refused under a new rule `engram/adopt/sealed`, not `engram/adopt/erased`.

**Why.** The erased rule carries purge semantics in adoption (a decided delete of the record); a sealed record's handling is different and needs its own id.

**Result.** Tested in the files wrapper's suite; the rule is on the dogfood report's list.

**Consequence.** A later card may purge such records.
