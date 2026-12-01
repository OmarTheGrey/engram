---
date: 2026-12-01
author: claude-agent
type: failure
card: RD2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/test/unit/no-bypass-posix.test.ts
  - docs/log/2026-12-01-rd2-finding-backtick-closed.md
supersedes: none
---

**What.** The test written first for the backtick gap passed before any change, once its backslash was escaped right.

**Why.** The gap had been closed by card E8.17's review; the first run failed only because the test's `\a` was read as `a`.

**Result.** The test was dropped, since `no-bypass.test.ts` already pins the spelling.

**Consequence.** Recorded as a finding; no code changed for the sixth gap.
