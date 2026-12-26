---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/governance.ts
  - docs/tasks/GV54.md
supersedes: none
---

**What.** The second review found no blocking point. Left, each with its card:

- `policyHistory` matches every gate event's body, so its cost grows with the log, off the guard path: card GV54, item 15.
- A decision's exported span carries no `policy_sha256`, so an operator cannot join spans to policies: card GV54, item 16.

**Why.** Neither is a defect of a decision, and each changes a statement or an export that has its own tests.

**Result.** Noted from the review as correct and kept: with a broken key file a served request answers 500, recovers once the file is mended, and records no membership change meanwhile; an actor id holding a forged record clause or quotes cannot move a change to another subject; `engram mcp` over stdio under its own `--policy` records one truthful change.

**Consequence.** Card GV54 gains two items.
