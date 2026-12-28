---
date: 2026-12-28
author: claude-orchestrator
type: failure
card: GV68
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/log/segment.ts
  - packages/core/test/unit/log/cut-parts.test.ts
supersedes: none
---

**What.** The first version of the seal in parts could run for ever.

**Why.** Each part appends a boundary that a later part must hold. With room for one entry a file, a run gained one entry and lost one each time.

**Result.** Found on rereading, before any run met it: the default bounds are far from it, a small character bound was not. A part now holds at least two entries whatever its characters, and an entry over 2^26 characters is refused, so two always fit one file's string. A test seals with a bound of one character.

**Consequence.** `--max-events` starts at 2.
