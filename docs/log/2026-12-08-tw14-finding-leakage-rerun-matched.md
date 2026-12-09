---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW14
chapter: evaluation
pillar: twin
hypothesis: none
evidence:
  - research/results/h1-leakage.json
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The reviewer reran `research/scripts/leakage.py` on the card's branch and got the committed bytes: sha256 50b712a9821fa96ad82d2f9f2d57ae114bc5da11ab13f10b0b440ab68daebdeb.

**Why.** An independent check that the row's bytes come from its script and not from a hand merge.

**Result.** It matched, as the builder's own second run had; the fix pass changes no probe and the row was rerun after it with the same bytes.

**Consequence.** None.
