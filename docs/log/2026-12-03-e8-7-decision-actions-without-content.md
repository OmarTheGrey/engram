---
date: 2026-12-03
author: claude-agent
type: decision
card: E8.7
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/Findings.tsx
  - packages/core/test/unit/plane/findings.test.ts
supersedes: none
---

**What.** A finding whose item the read filter would not return (its validity ended, for example) is listed by its id alone, and its resolve actions are still offered.

**Why.** The viewer saw the lint event as a member of the scope, and the gate decides whether it may write the item; an expired-validity finding is exactly such an item, and retiring it is its natural answer.

**Result.** No content is shown that the read filter withholds; the write gate refuses whoever may not write. Cost if wrong: a member acts on an item whose text it cannot see.

**Consequence.** Nothing else.
