---
date: 2026-12-02
author: claude-agent
type: change
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/src/db/sqlite.ts
  - packages/cli/src/erase.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** Review findings E9.14-6 to -9 and -11 fixed.

**Why.** The review's minors.

**Result.** Checkpoints count under any trusted key and erase checks the chain unpinned (a rotated key is no refusal; tested both ways). verify-receipt opens a SQLite log read only (`openSqlite(path, { readOnly: true })`); two runs over a left-behind WAL change no byte (tested). A store's error is named by its class only. The receipt's note states that the offboarding's time and counts confirm a guess for whoever knows who left when. A target's sealed flag is compared with the store given (tested both ways). ADR 0051's Postgres line holds under either mode.

**Consequence.** Nothing.
