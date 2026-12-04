---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.19
chapter: discussion
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/skill/engram/references/loops.md
  - packages/mcp/test/skill-examples.test.ts
supersedes: none
---

**What.** Running the draft's examples against the plane corrected five of them: a model write to `team:x` is denied under medium (model content stays in person scope), a held candidate is not recalled (`memory_get` answers unknown), refusing a request needs a policy approval block, a close is proposed only for an older version, and `memory_get` takes `item_id`, not `id`.

**Why.** The draft followed E8.18's brief; the plane's answers are the ground truth an agent meets.

**Result.** Each loop now shows what the plane does: check, then write in your own scope; judge a hold on what you wrote and the plan's reason; supersede a fixture fact; grant on an item you own.

**Consequence.** None beyond the loops; nothing in the plane changed.
