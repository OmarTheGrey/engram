---
date: 2026-12-24
author: claude-orchestrator
type: decision
card: GV52
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV52.md
  - docs/tasks/GV50.md
  - packages/core/src/receipt.ts
  - packages/core/test/unit/receipt.test.ts
  - packages/core/src/plane/principal.ts
  - packages/core/test/property/principal-snapshot.test.ts
supersedes: docs/log/2026-12-23-gv52-decision-unchained-label-counts.md
---

**What.** At the rebase onto GV50 (#357, d3d597c98), where both cards closed the same review point, GV50's version was kept and this card's dropped: the receipt's label limit for an item written before the chain and its sealing-store pin (GV9 points 1 to 4), the principal header's "next resolve" wording (GV4 point 2), and `audit verify` and `ropa` without the operator key (GV49 points 2 to 4). This card's untrusted-key test and listener test stay. GV50's GV51.md stub is unchanged; this card's file is GV52.md.

**Why.** GV50 merged first and was reviewed; two versions of one rule would disagree. GV50 item 3's epoch identity also closes GV52.md's row 4, needing no migration.

**Result.** GV52.md's triage recounted: 33 fixed, 21 already done, 18 left. The receipt, audit, principal snapshot and MCP tests rerun on the rebased head.

**Consequence.** The receipt behaves as GV50 built it.
