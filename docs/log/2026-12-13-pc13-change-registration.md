---
date: 2026-12-13
author: claude-orchestrator
type: change
card: PC13
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/research/preregistration.md
  - research/analysis/cluster.py
  - research/analysis/holm.py
  - research/scripts/arms_cost.py
  - research/scripts/label_audit_sample.py
  - research/scripts/label_audit_agreement.py
  - research/tests/test_prereg.py
  - "uv run pytest research/tests/test_prereg.py research/tests/test_label_audit.py research/tests/test_cluster.py research/tests/test_holm.py research/tests/test_arms_cost.py"
supersedes: none
---

**What.** The pre-registration gains "The evaluation plan's experiments (card PC13)" (statistics, the benchmark, E1 to E9, drops, the recount) and appended amendments; the cluster bootstrap, `holm_thesis`, the recount script and the audit's declared sheet kinds are built test first.

**Why.** ADR 0073, decision 25, left the registration to this card, before the `prereg-interim` tag.

**Result.** Every registered line of the base still begins a line (`research/tests/prereg_before_pc13.json`). Pilot-run code edited: none. Registered bytes: no preset, condition, registered, pilot or interim config, fixture, cassette or committed result moved; the one new row is `research/results/h1-arms-cost.json`; card PC11's design and caps are read, not rewritten; the draw records of the audit configs are unchanged, since `label_audit_draw.py` reads no `readers` field.

**Consequence.** Harness cards PC14 to PC19 build what has no card.
