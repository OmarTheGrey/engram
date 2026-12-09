---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW16
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/ask.ts
supersedes: none
---

**What.** An ask into a person scope an offboarding is erasing is refused under `engram/offboard/erasing`, and one into a scope whose key was shredded under `engram/erasure/shredded`: both tell the asker the person was offboarded.

**Why.** Nothing can be written into those scopes; the alternative, accepting an ask that can never be answered, is card TW28's to decide (asking a person who has left), which the card puts out of scope.

**Result.** Recorded in ADR 0053's amendment; no test pins the words.

**Consequence.** Card TW28 decides what an asker is told about a leaver.
