---
date: 2026-12-21
author: claude-orchestrator
type: change
card: PC18
chapter: implementation
pillar: research
hypothesis: H1
evidence:
  - research/analysis/freeze.py
  - research/analysis/partner.py
  - research/tests/test_freeze.py
  - "PYTHONUTF8=1 make test-repro"
supersedes: docs/log/2026-12-14-pc18-change-fix-pass.md
---

**What.** The first fix pass, as its superseded entry records it: the freeze manifest and milestone, partner p-values read from committed results, H1 undecided with MEM-INV-Bench missing, H2's bound test, open choices labelled. Its no-verdict rule is superseded by the second pass's decision.

**Why.** Its entry said "Registered bytes: no MANIFEST row moved" without running the check after that pass.

**Result.** Pilot-run code edited: none. Registered bytes: `make test-repro` ran on 2026-12-21 over both passes' code and was stopped after 95 minutes, under the lead's limit on long runs: 17 rows reproduced in it; h4-holm-levels failed there on memory, beside another suite, and reproduced alone, as did h1-arms-cost, h1-pilot-design and h1-interval-coverage. No row differed. The other 23 rows, from h2-frontier-axes on, are backlogged.

**Consequence.** No registered result reached so far moved by this card's code.
