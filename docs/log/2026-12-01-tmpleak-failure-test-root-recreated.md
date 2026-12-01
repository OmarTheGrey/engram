---
date: 2026-12-01
author: claude-agent
type: failure
card: TMPLEAK
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - packages/runner/test/temp-leak.test.ts
supersedes: none
---

**What.** The first run of the runner temp-leak test, before the fix, left its own private temporary root (`engram-tmpleak-test-*`) in the real temporary folder, holding `engram-b4-*/.pi-agent`.

**Why.** pi's late write recreated the whole path, the test's root included, after the test had removed it: the same race as the leak, one level up.

**Result.** Found while checking for Letta folders; the one folder, made at 18:25 by that run, was removed by hand. After the fix no run leaves one.

**Consequence.** None; the fix removes the cause.
