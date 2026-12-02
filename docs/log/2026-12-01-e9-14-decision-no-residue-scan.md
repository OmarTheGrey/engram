---
date: 2026-12-01
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/residue.ts
  - packages/core/src/receipt.ts
supersedes: none
---

**What.** The receipt does not call card X19's `findResidue`, and `residue.ts`'s header says so.

**Why.** That header expected E9.14 to search for the hashes a receipt names.

**Result.** A content-free receipt holds no content or content hash to search for: an unsalted hash would confirm a guess. The verifier rereads instead by the erased items' store refs from the log (a record stated deleted that is back is invalid), lists the person scope, reads a store's own history, and searches a SQLite log's bytes for the wrapped keys by digest. An issue-time scan with plaintext needles would be an ungated cross-scope read.

**Consequence.** A residue search by content stays card X19's check.
