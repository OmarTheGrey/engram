---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.17
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/dogfood-knowledge.test.ts
supersedes: none
---

**What.** The first draft of the printed-report test asserted that the script's stderr was empty; it failed on every log.

**Why.** Node prints an ExperimentalWarning for `node:sqlite` on stderr, which the report cannot suppress without changing the script's output under the twin profile.

**Result.** The test now asserts stderr holds no line of the report's own (`dogfood-report:`) and none of the planted words, ids or names.

**Consequence.** Nothing else; the twin's tests never checked stderr.
