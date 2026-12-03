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

**What.** The first withdrawal case reported "a withdrawal that puts back no version".

**Why.** The test built the adoption event before the log's first events, so its seq sorted first and the report replayed it before the item existed.

**Result.** The events are now built in log order; the case reports zero, and removing the report's recovery skip makes it fail.

**Consequence.** Hand-built logs in this file are built in seq order.
