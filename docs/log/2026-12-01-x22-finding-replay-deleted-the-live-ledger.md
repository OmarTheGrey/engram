---
date: 2026-12-01
author: claude-agent
type: finding
card: X22
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - Makefile
  - packages/runner/src/journal.ts
  - packages/runner/src/spend-cap.ts
supersedes: none
---

**What.** `make run ... REPLAY=1` writes into the same folder as `LIVE=1` (`<name>-live`), and a fresh journal removes that folder's usage.jsonl, so before this card a replay erased the record of what the live run spent.

**Why.** A sum over ledgers on disk undercounts by every ledger a later run replaced, which is the smoke run's own procedure (a live run, then a replay that must make zero new calls).

**Result.** Under a cap, a fresh run, a replay included, now renames a paid ledger to `spent-<k>.usage.jsonl` before the journal replaces it, and the sum reads those files. With no cap set the old behaviour stands, as the card requires.

**Consequence.** The operator keeps `ENGRAM_SPEND_CAP_USD` set for every run of the programme, replays included, from the first live call; a replay run without it loses the live ledger from the count.
