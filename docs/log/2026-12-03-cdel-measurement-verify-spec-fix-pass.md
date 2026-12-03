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

**What.** `make verify-spec` on the model with the conditional purge, then the trace replay row, after the review fix pass of card CDEL (the purge gained a read and one event on its "changed" path, CDEL-11) (MANIFEST, `h1-quint-trace-replay.json`) rerun alone.

**Why.** `adoptPurge` changed and the code's purge now calls the store's conditional delete, so both the model's checks and the replay are reachable.

**Result.** Exit 0, as on the card's first run: 8 scenario tests on good (`purgeKeepsEditTest` among them), no violation in good's simulation at seeds 1 to 3 or in three offboardings (5,000 traces of 60 steps each), broken refuted on erasureHolds, noWriteWhileErasing and noStaleAppend, Apalache clean on good to depth 4 and refuting broken. The 211 regenerated traces are byte for byte the committed ones (no seed-1 trace edits a record between a refusal and its purge), and 226 replay tests pass. The row's sha256 is unchanged, `e57b83a4...`. A proof of concept on the model's bounded traces.

**Consequence.** No trace or row moves.
