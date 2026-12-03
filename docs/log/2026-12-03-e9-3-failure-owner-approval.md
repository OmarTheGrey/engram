---
date: 2026-12-03
author: claude-agent
type: failure
card: E9.3
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/test/unit/plane/knowledge.test.ts
supersedes: none
---

**What.** The first version of the review-policy test had the item's owner approve the held close, and the plane denied it.

**Why.** An owner cannot approve its own item (ADR 0026), and the close's writer cannot approve it either.

**Result.** "person:omar owns item ... and cannot approve its own item"; a third member approves in the test now, and it passes.

**Consequence.** None.
