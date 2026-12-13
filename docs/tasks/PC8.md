# PC8 H3's pilot: model lints on the seeded-fault set

Card PC12 (2026-12-13): the paid run is the last step. H3's interim config is written (`research/configs/interim/interim-h3.json`, the first 20 states, grounding off and on, on Gemma 4 31B, free), and its live run is refused, as this card's is, until the lint runner checks each call and can stop at the day's request budget and resume; this card adds that check, then the interim run comes first, before gate D where it can, or its row is recorded as not shown with that reason. This card's paid run is ninth in the window of 1 to 14 February 2027, after gate D, and is cut to 150 states first if the paid total passes 150 dollars.

Card PC11 (2026-12-13): H3 stays a pilot, at seed 1 on 238 states, M1 Qwen4-35B-A3B, cap 61.03; card L3's variance pilot runs from its pilot copy `research/configs/pilot-h3-l3.json` at seeds 1 to 3, H3's spread across seeds. And the live runs are the project's last stage, with no fixed date (the lead's words of 2026-12-13, "we keep the testing to thew last stage of the project as we did before for max work concurrency and best results"); card PC12 sets the gates' new dates and order and the interim checks without a paid model, after card PC11. Immediately before the first live call the listings are read again and the design rerun (`research/scripts/pilot_design.py --write-configs`), as the price check enforces. Where this card names a date, the roster of 2026-12-07, terra as judge, three seeds or card PC10's figures, card PC11 supersedes it.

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
