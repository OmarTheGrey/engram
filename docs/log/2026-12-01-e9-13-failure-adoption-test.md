---
date: 2026-12-01
author: claude-agent
type: failure
card: E9.13
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/adapters/test/files/sealed.test.ts
supersedes: none
---

**What.** The adoption refusal test first saw the gate's deny: its policy refused `import` in person scopes, and `Plane.read` adopts nothing by itself.

**Why.** The plane refuses after the gate allows; adoption runs through `adoptStoreItems`.

**Result.** The policy allows import and the test calls adoption; the refusal is `engram/adopt/sealed`.

**Consequence.** Nothing.
