---
date: 2027-01-02
author: claude-orchestrator
type: change
card: GV54
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/refused.ts
  - packages/cli/src/commands.ts
  - docs/decisions/0077-a-store-is-asked-what-changed-before-a-read.md
supersedes: none
---

**What.** A refused file is said to be refused when last judged, and judged again once its content changes. Its name is printed without control characters.

**Why.** The words (not in memory) were false where an earlier version is. A refusal also outlives the policy that made it. And a file's name may hold a line break that forges a line.

**Result.** The same words on each surface. A record put back after its retraction and then refused is no longer read at every read. Doctor's count of missed edits outlives the marks' new shape.

**Consequence.** Judging again at a policy change, and the grant that tells of a hidden item, are items 25 and 24 of card GV54.
