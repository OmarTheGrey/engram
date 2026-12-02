---
date: 2026-12-02
author: claude-agent
type: change
card: E9.14
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/erase.ts
  - packages/cli/test/erase.test.ts
supersedes: none
---

**What.** Review finding E9.14-2 fixed: `engram erase --receipt` checks, before anything is erased, that the receipt's folder exists and takes a new file, and writes the receipt to a temporary file renamed into place.

**Why.** A failed write left the erasure done and no receipt.

**Result.** A missing folder or one that refuses a file is a usage error (exit 2) with every record still in the store (tested). No temporary file is left after a write (tested).

**Consequence.** The backlog row for issuing a receipt for an earlier offboarding stays.
