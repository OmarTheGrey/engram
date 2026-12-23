---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - docs/log/2026-12-23-gv18-decision-explain-json-shape.md
  - packages/cli/src/commands.ts
supersedes: none
---

**What.** A limit the third review named: `engram explain --json` answers an array of explanations for most reads and the route's object for a rolled-up one, so a script must branch on the shape.

**Why.** The second fix pass kept the array for every read never rolled up, byte for byte, so registered runs and existing scripts read the same; only a rolled-up read, which has no rows to put in an array, takes the object.

**Result.** Kept as decided; not changed in this pass.

**Consequence.** A later card may add a flag that always answers the route's object; it is in the backlog in PR.md.
