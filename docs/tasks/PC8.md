# PC8 H3's pilot: model lints on the seeded-fault set

Status: planned, proof-of-concept programme (2026-11-29).

From `docs/tasks/poc-plan.md` and ADR 0054. Lane: research. Week: W12. Effort: S. Read AGENTS.md, cards L3, L4, L9 and L10, `research/configs/l3-pilot.json` and `research/results/h3-lint-floor.json` before starting.

Goal: On a seeded subsample of card L2's fault set, on M1: what the model lints (contradiction, unsupported claim) add to the deterministic floor per fault class, with and without quote grounding, and their spread across seeds, in `research/results/h3-pilot.json`.

Why: H3 has two halves. The first, that lints flag faulty memory with useful precision, is cheap to show on a real model: the engineering exists and `research/configs/l3-pilot.json` already counts 54 calls (51 before card L10 added the later-update fixture). The second, that lints recover usefulness enforcement loses, needs condition C6, which the runner does not build yet.

Steps:

1. L3's variance pilot as designed (`make run CONFIG=research/configs/l3-pilot.json MODEL=<M1> LIVE=1`, then `make l3-variance`).
2. The lint-delta run on the drawn states (`research/configs/pilot-h3.json`, the shape of `h3-lint-model.json` at pilot size), then `make h3-lint-delta` on it: precision and recall per class with intervals, keyed and unkeyed apart.
3. The same states with `lints.model.evidence` on (card L9), so the pilot shows on a real model how often a flag's quote is found, which the scripted run could not.
4. The recovery half of H3 is recorded as `not shown` in the claims ledger, with C6's absence as the reason; building C6 in the runner is a backlog row, not this card.
5. The MANIFEST row with status `pilot`, its register section, the claim's tier, and the live cassettes deposited (ADR 0036).

Files: research/configs/pilot-h3.json, research/configs/l3-variance.json, research/configs/h3-lint-delta.json (the model each names), research/scripts/pilot_h3.py, research/tests/test_pilot_h3.py, research/results/h3-pilot.json, research/results/MANIFEST.md, research/configs/results-register.json, research/configs/claims.json, docs/tasks/backlog.md, docs/research/, docs/log/

Depends on: PC7 (H2's live runs ended: the pilots run strictly in order H1, H4, H2, H3, H5, since card PC3's caps are cumulative in that order); L10 merged (the contradiction prompt counts a later update), as L3's live pilot already requires; and, before any live lint call, the per-call cap check: a lint or fault-set run records every call into the spend root and checks the cap between calls, and the fault-set config takes `spend_cap_usd` (H3's cumulative cap, 117.19) and `evidence` (card PC3's precondition for H3; backlog row "The spend cap for live lint runs"). Until then the runner refuses a live lint run under `ENGRAM_SPEND_CAP_USD`, which the operator exports for the whole programme.

Acceptance: `uv run pytest research/tests/test_pilot_h3.py`, `REPLAY=1` with zero new calls, and `make test-repro` for the new row

Must not move: any existing MANIFEST row; the full-size `h3-lint-model.json` (95,217 calls, not run).

Out of scope: C6; HaluMem (unregistered); the NLI tier beyond what is already committed.
