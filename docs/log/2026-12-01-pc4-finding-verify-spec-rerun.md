---
date: 2026-12-01
author: claude-agent
type: finding
card: PC4
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - specs/commit.qnt
  - specs/README.md
  - specs/traces
  - "make verify-spec"
supersedes: none
---

**What.** `make verify-spec` was run alone on branch a3-pc4 at 1bef6832, with a JVM, on the Quint model as card E1.7 left it, so the ledger's model-checked claim cites a run of the committed model, not only card E1.5's run of the earlier one.

**Why.** The independent review of card PC4 (finding PC4-4) found that no log entry recorded an Apalache run after E1.7 changed `specs/commit.qnt`.

**Result.** Exit 0. Apalache 0.62.4: `good` to depth 4, no violation (120431 ms); `broken` refuted on noWriteWhileErasing and on noStaleAppend within 4 steps. Simulation: `good` at seeds 1 to 3 and three offboardings at seed 1, 5,000 traces of 60 steps each, no violation; `broken` refuted on erasureHolds, noWriteWhileErasing and noStaleAppend. Scenario tests passed; 211 traces packed with `specs/traces` unchanged; trace replay 226 tests passed.

**Consequence.** Evidence `quint-bounded` in the claims config cites this entry.
