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

**What.** The limit is one open question per asker and person, with no total: an asker may ask every person, and any number of made-up person scopes, each costing one event, and under `erasure.mode: shred` a data key for each new scope. Found by card TW16's review.

**Why.** A total per asker was not in the card; a made-up scope cannot be told from a real one without an oracle.

**Result.** Not fixed.

**Consequence.** A policy option for a total per asker, counted from the log, is a later card's.
