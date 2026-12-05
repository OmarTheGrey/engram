---
date: 2026-12-05
author: claude-orchestrator
type: failure
card: TW39
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/scripts/reproduce.py
  - research/scripts/h4_holm_levels.py
  - research/scripts/gate_mutation_audit.py
  - research/scripts/h2_cedar_properties.py
supersedes: none
---

**What.** On the first full `make test-repro`, three rows failed for the environment, not for the code:

- `h4-holm-levels`: numpy could not allocate 188 MiB, and 32 MiB with two workers, while other suites ran.
- `h1-gate-mutation-audit`: the script refuses an uncommitted tree, and mutant `I6-held-kind-ignored` hit an unhandled error under memory pressure.
- `h2-cedar-properties`: skipped, because cvc5 was missing.

**Why.** The machine was shared, the branch was not yet committed, and cvc5 sat in another worktree's `.engram/upstream`.

**Result.** All three passed once the cause was removed: `ENGRAM_RESEARCH_WORKERS=1`, a committed tree, and cvc5 1.4.2 copied in.

**Consequence.** Commit before the audit row, and run the H4 rows with few workers.
