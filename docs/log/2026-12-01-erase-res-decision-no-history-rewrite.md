---
date: 2026-12-01
author: claude-agent
type: decision
card: ERASE-RES
chapter: design
pillar: twin
hypothesis: none
evidence:
  - docs/decisions/0010-retention-retires.md
  - packages/adapters/test/letta/sealed.test.ts
supersedes: none
---

**What.** A rewrite of Letta's git history after an erasure is out of scope; under redaction the history keeps every version in plaintext, and the report says so; under shred it keeps them sealed.

**Why.** A rewrite (filter-repo and a forced update) gives every later commit a new id, breaks every clone and remote and Letta's own commits, runs a command ADR 0028 rules out, and never reaches a clone. Sealing reaches every copy.

**Result.** `sealed.test.ts` pins both: under redaction the erased text is in git's objects and the report's `native_history` line names it; under shred it is not, and the history opens to ciphertext.

**Consequence.** ADR 0010's amendment of 2026-12-01 states it.
