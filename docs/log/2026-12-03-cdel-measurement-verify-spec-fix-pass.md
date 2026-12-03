---
date: 2026-12-03
author: claude-agent
type: measurement
card: CDEL
chapter: evaluation
pillar: plane
hypothesis: none
evidence:
  - make verify-spec
  - specs/commit.qnt
  - specs/traces
  - research/results/h1-quint-trace-replay.json
  - research/configs/quint-trace-replay.json
  - uv run python research/scripts/quint_trace_replay.py --config research/configs/quint-trace-replay.json --out research/results/h1-quint-trace-replay.json
supersedes: docs/log/2026-12-03-cdel-measurement-verify-spec.md
---

**What.** `make verify-spec`, then the trace replay row (MANIFEST, `h1-quint-trace-replay.json`) rerun alone, after card CDEL's review fix pass.

**Why.** The purge gained a read and one event on its "changed" path (CDEL-11), so both are reachable.

**Result.** Exit 0: 8 scenario tests on good, no violation in good's simulation (seeds 1 to 3) or three offboardings, broken refuted on erasureHolds, noWriteWhileErasing and noStaleAppend, Apalache clean on good to depth 4 and refuting broken. The 211 regenerated traces are byte for byte the committed ones and 226 replay tests pass; the row's sha256 is unchanged, `e57b83a4...`. A proof of concept on the model's bounded traces.

**Consequence.** No trace or row moves.
