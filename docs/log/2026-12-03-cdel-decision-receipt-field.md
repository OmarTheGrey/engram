---
date: 2026-12-03
author: claude-agent
type: decision
card: CDEL
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - research/results/h3-erasure-receipt.json
supersedes: none
---

**What.** The receipt's store target carries `conditional_delete` only when the store's purge is not atomic, and the limit's text cites card CDEL, not the ADR number.

**Why.** A field on every target would change every receipt and the verification of every receipt issued before; absent for an atomic store, old receipts recompute unchanged. The ADR's number is assigned at merge, and a limit is signed text.

**Result.** The receipt row (fake store, atomic) needs no rerun; the residue configs' sentence cites the card too.

**Consequence.** A verifier does not yet compare the stated field with the store it is given, as it does `native_history`; a backlog row.
