---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/Procedures.tsx
  - test/e2e/govern-recheck.e2e.test.ts
supersedes: none
---

**What.** Choosing Procedures from the narrow menu or the palette gave its heading the focus, and lost it to the body when the answer came.

**Why.** The loading state and the loaded page each drew a heading of their own, so the one that had the focus was taken away. The focus test covered two pages, neither of them this one.

**Result.** One heading stands over every state of the page. The test now goes to each of the sixteen pages by the menu and by the palette, waits until every call is answered, and finds the focus at the heading. It failed on Procedures alone.

**Consequence.** A page draws its heading once, above what loads.
