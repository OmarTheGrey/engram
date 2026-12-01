---
date: 2026-12-01
author: claude-agent
type: finding
card: E2.16
chapter: evaluation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/results/h1-redteam.json
  - research/results/h1-gate-mutation-audit.json
  - research/results/h1-crosswalk.json
  - research/results/h1-injection-screen.json
  - "uv run python research/scripts/gate_mutation_audit.py --config research/configs/gate-mutation-audit.json --out <tmp>"
supersedes: none
---

**What.** The card's guard: every MANIFEST row and cassette its change can reach was rerun alone, one at a time.

**Why.** The ref scan reaches policies with the guards on, the word rule reaches bypass reasons and the recorder's scrub (and through it card D2's prompts), and the invariants file is what the mutation audit runs.

**Result.** Same sha256 as committed: h1-redteam c1e73f53..., h1-gate-mutation-audit 842da604... (32 of 34 killed, as before), h1-crosswalk cb41e492..., h1-injection-screen 3e35dd39.... `make run` of `d2-induce-fixture` and `d3-validate-fixture` replayed from their cassettes with no miss. Only h1-secret-guard moved, as the card names. No registered config, preset or fixture changed.

**Consequence.** Nothing registered moves; the orchestrator's full `make test-repro` covers the remaining rows, none of which reaches this change.
