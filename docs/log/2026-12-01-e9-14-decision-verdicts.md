---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** Settled what valid, invalid and unchecked mean.

**Why.** The card names the three answers and that an unreread store is never valid; it leaves residue the receipt itself admits, and limits no check reaches, open.

**Result.** Invalid: the receipt, the log or a store says otherwise. Unchecked: nothing failed, but a check could not run (no trusted key, no store, a store that errors, a Postgres log's pages) or found what the receipt names as left (a refused record, a not-found ref, a store's own history, a wrapped key in the bytes). Valid only when every check ran and agreed. Standing limits (backups, free pages under redaction, a store's own files) are listed and do not lower the verdict, or valid could never be reached.

**Consequence.** If wrong, a verifier reads valid where a reader expects proof of physical destruction; the notes say what valid means.
