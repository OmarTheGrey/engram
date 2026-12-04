---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.19
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/skill-calls.ts
  - packages/mcp/skill/engram/references/loops.md
  - docs/decisions/XXXX-installing-engram-into-any-harness.md
supersedes: none
---

**What.** The skill's example calls are ```engram-call blocks of `tool`, `args`, `expect` and `save` lines; outcome classes are ok, allow, deny, hold, plan, unknown, invalid and not_implemented.

**Why.** A reader must be able to follow a block as written, and a test must be able to run it; the classes are the plane's own words and E8.18's `next:` outcomes, `unknown` rather than the brief's `refused` since the server answers an unreadable id as unknown.

**Result.** `save: token=confirm` keeps a plan's confirm token for the next block, so every two-call act is shown as two calls; a section whose loop needs content guards or an approval block names the policy keys in an HTML comment, invisible when rendered.

**Consequence.** ADR XXXX decision 10.
