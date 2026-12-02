---
date: 2026-12-02
author: claude-agent
type: decision
card: E9.14
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/log/sqlite-bytes.ts
  - packages/core/src/receipt.ts
supersedes: none
---

**What.** Settled, for E914V-4: the bytes check's gap (overflow, freelist-trunk and pointer-map pages are not read) is stated in sqlite-bytes.ts, among the receipt's limits for a SQLite log under redaction, and in ADR 0051's amendment; the check is unchanged.

**Why.** The verification found no file that scans clean with a canary left in 300 seeded workloads, and reading overflow pages needs the b-tree walked from its roots.

**Result.** A limit nobody checks, listed, as the rule for such limits says.

**Consequence.** Nothing.
