---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/receipt.ts
  - packages/core/test/unit/receipt.test.ts
  - docs/decisions/0010-retention-retires.md
  - docs/decisions/0051-crypto-shredded-erasure.md
  - research/results/h3-erasure-receipt.json
  - research/results/h1-audit-report.json
supersedes: none
---

**What.** The final review passed the card; five points remain.

**Why.** (1) receipt.ts `labelledErased` reads chain entries only, so a labelled item written before the chain began is skipped: a throwaway probe (an unchained log, a labelled write, then keepChain, offboard, erasureReceipt) gave no label limit under redaction or shred, record=ok. Only a direct core caller reaches it: openWorkspace chains every surface's log. Fix: treat a redacted pre-genesis body at schema_version 2 as labelled. (2) The receipt test's labelled block skips shred over a sealing store; correct in the probe, unpinned. (3) ADR 0010 line 21 omits the label from what erasure redacts. (4) ADR 0051 decision 2's "from the targets and the mode alone" no longer holds; say "and conditions the log states". (5) The reviewer reran erasure_receipt.py (1c595a12) and audit_report.py (d5038406), both byte for byte.

**Result.** Recorded at merge.

**Consequence.** A later Govern card takes (1) to (4).