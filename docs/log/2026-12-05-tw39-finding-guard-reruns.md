---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW39
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/scripts/reproduce.py
  - packages/core/test/unit/policy/load-options.test.ts
  - packages/runner/test/conditions.test.ts
supersedes: none
---

**What.** Every MANIFEST row was rerun on this branch: 40 of 40 regenerate to their recorded sha256, `h2-cedar-properties` with cvc5 1.4.2 copied into `.engram/upstream`. `docs/research/results.html` is current.

**Why.** The card's Guard: the policy loader and schema are code every pilot config parses its policy with.

**Result.** `make test-repro` gave 37 of 40; three reran alone, all ok. `h4-holm-levels` had failed on memory (numpy could not allocate 188 MiB while a test suite ran beside it) and passed with `ENGRAM_RESEARCH_WORKERS=1`; `h1-gate-mutation-audit` refuses an uncommitted tree and passed once committed (842da604...); `h2-cedar-properties` was skipped for cvc5. Registered bytes: none moved, and `git status` shows no fixture, cassette or result changed.

**Consequence.** None.
