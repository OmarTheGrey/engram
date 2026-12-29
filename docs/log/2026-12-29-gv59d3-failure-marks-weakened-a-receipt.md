---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/test/erase.test.ts
  - packages/core/src/plane/store-marks.ts
  - packages/server/src/erase.ts
supersedes: none
---

**What.** After an erasure with its log compacted, the receipt's check of the log's bytes went from valid to unchecked by itself, in an open server, and over a large store by anyone's first read.

**Why.** The erasure takes the marks away, and the next pass wrote them as new rows. New rows split pages and leave stray bytes that the check cannot tell from erased ones. One trial on a tiny log had made it look no worse than an ordinary read. On the code before, a read did no such thing.

**Result.** A reclaim now makes the marks again before it compacts the file, and a later save writes one row in its place. A background pass writes nothing until the log is used. Both are tested with the real check.

**Consequence.** A claim that something was always so is measured on the code before, more than once.
