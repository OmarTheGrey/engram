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
  - docs/decisions/0053-approval-queue-as-a-projection.md
supersedes: none
---

**What.** An ask of a live person and of one the log never held answer the asker alike, but not an offboarded person: the asker's list shows the question `closed` at the offboarding's time, and under `erasure.mode: shred` a new ask is refused under `engram/erasure/shredded` (under delete mode it is accepted). Found by card TW16's review.

**Why.** The erasure closes the question and shred keeps the scope empty; no other answer was decided.

**Result.** The five places that claimed no oracle outright (ADR 0053's amendment, consistency row R13, the route's summary, `AskPersonResponse`, the skill's loop) now name the exception.

**Consequence.** Left to card TW28, which decides how a leaver is asked.
