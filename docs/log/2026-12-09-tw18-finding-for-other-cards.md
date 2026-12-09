---
date: 2026-12-09
author: claude-orchestrator
type: finding
card: TW18
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/commands.ts
  - packages/core/src/plane/hold.ts
supersedes: none
---

**What.** Met on the way, belonging elsewhere: `engram twin answer` prints a held outcome as "held: held, not given", since its print adds the outcome word to core's message (card TW17's CLI); `HeldAnswer.held_under` is the rule its request opened under, the gate's allow rule for a mark-held answer, which the marks field explains; a decline answers no `notice` field (the notice is in `events`).

**Why.** Seen by the surface builders.

**Result.** Left as they are; recorded here.

**Consequence.** A backlog row names the first.
