---
date: 2026-12-02
author: claude-agent
type: decision
card: ERASE-RES
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - packages/bench/src/residue/check.ts
  - research/scripts/h3_erasure_residue.py
supersedes: none
---

**What.** Review finding ERASE-RES-3, decided under delegation: the residue check searches every tier twice, after the offboardings before the adoption writes anything (`at_offboarding`), and after the adoption, and both residue rows report both.

**Why.** The adoption's own events reuse SQLite's free pages, so its byte tiers after it read about half what the offboardings leave; one reading mixed the card's purge with that reuse.

**Result.** The configs' limits, the register's notes and headlines and the claims ledger say which reading is which.

**Consequence.** U7, if registered from this row, takes the offboardings' residue from `at_offboarding`.
