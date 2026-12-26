---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/view/src/twin.ts
  - packages/view/src/profile.ts
  - packages/ui/src/console/Time.tsx
  - packages/ui/test/times.test.ts
  - docs/tasks/GV24b.md
supersedes: none
---

**What.** A grant ending as 31 December starts read as good until 31 December, a day too late. A recorded reason quoted inside a longer message had its times rewritten.

**Why.** The shared sentence cut an end to its day, and the page passed a server's whole message through the rewriting.

**Result.** Every end is the full time, in the console, the terminal interface and the profile the CLI prints; no other end was cut. A start may be a day, its exact value kept in the element. A quoted reason stays as recorded. On a phone the Workspace labels source and rank.

**Consequence.** Card GV24b begins with the item's words for an approver, and takes the reviewer's four wishes.
