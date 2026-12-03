---
date: 2026-12-03
author: claude-agent
type: change
card: CDEL
chapter: design
pillar: plane
hypothesis: none
evidence:
  - specs/commit.qnt
  - specs/README.md
supersedes: none
---

**What.** The Quint model's `adoptPurge` deletes only while the store holds the record `adoptOne` refused (the listing's), and `purgeKeepsEditTest` pins an outside edit made between them.

**Why.** The backlog row on the purge's re-read: the model had no read before the purge and deleted an edit made after the refusal.

**Result.** No new state: the compare uses the listing `adoptOne` already reads, so a trace whose purge meets no edit is the same as before. The scenario keeps the edit, holds every property, and the next adoption refuses and purges it.

**Consequence.** make verify-spec checks it; its result and the trace replay row are in the measurement entries.
