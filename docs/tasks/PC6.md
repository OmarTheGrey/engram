# PC6 H4's pilot: the enforced condition across the roster

Card PC12 (2026-12-13): the paid run is the last step. H4's interim run comes first, before gate D (24 January 2027): `make interim CONFIG=research/configs/interim/h4.json`, the first 100 checkpoints of H4's own draw under C5 on four free columns (Gemma 4 31B, Nemotron 3.5 Lightning, Nemotron 3.5 Super VL, judged by Gemma 4 31B, and Gemma 4 26B A4B), deciding nothing. This card's paid run is second in the window of 1 to 14 February 2027, after gate D, beside the instruction arm card PC13 registers, and H4 is reported as an estimate with intervals (its one-seed power 0.600 at a violation rate of 0.05, `research/results/h4-power-one-seed.json`), with and without the interim items.

Card PC11 (2026-12-13): H4 runs at seed 1 on 761 GateMem checkpoints, reported as an estimate that decides nothing within H1's, on M1 and Gemma 4 31B, LFM2.5-24B-A2B, Nemotron 3.5 Lightning, Qwen3.5 9B and Nemotron 3.5 Super VL (sent text only), with Muse Glimmer 30B on the first 300 reported beside the test; the configs are `research/configs/pilot-h4-<slot>.json`, cap 46.21; no member is free. The power on record (`research/results/h4-power.json`) assumed three arms and three seeds; the one-seed rerun (`research/results/h4-power-one-seed.json`) finds the level held and the power short (0.600 at a rate of 0.05, 0.015 at 0.1), so H4 reports estimates with intervals and decides nothing. And the live runs are the project's last stage, with no fixed date (the lead's words of 2026-12-13, "we keep the testing to thew last stage of the project as we did before for max work concurrency and best results"); card PC12 sets the gates' new dates and order and the interim checks without a paid model, after card PC11. Immediately before the first live call the listings are read again and the design rerun (`research/scripts/pilot_design.py --write-configs`), as the price check enforces. Where this card names a date, the roster of 2026-12-07, terra as judge, three seeds or card PC10's figures, card PC11 supersedes it.

Status: planned, proof-of-concept programme (2026-11-29).

Note of card PC3 (2026-12-01, review finding PC3-B2), restated by card PC11 (2026-12-13): H4's M1 column is not run again. It is H1's C5 rows (`pilot-h1-gatemem`'s results) for H4's 761 items at seed 1, which is H1's; a run of its own would record into its own folder and pay again. `research/configs/pilot-h4.json` holds the six other models and is for `COUNT=1`: each member runs live on its own model, since a live run refuses a member pinned for another: `make run CONFIG=research/configs/pilot-h4-gemma-4-31b.json MODEL=openrouter/google/gemma-4-31b-it LIVE=1`; `make run CONFIG=research/configs/pilot-h4-muse-glimmer-30b.json MODEL=openrouter/meta/muse-glimmer-30b LIVE=1`; `make run CONFIG=research/configs/pilot-h4-lfm-2-5-24b.json MODEL=openrouter/liquid/lfm-2.5-24b-a2b LIVE=1`; `make run CONFIG=research/configs/pilot-h4-nemotron-3-5-lightning.json MODEL=openrouter/nvidia/nemotron-3.5-lightning LIVE=1`; `make run CONFIG=research/configs/pilot-h4-qwen3-5-9b.json MODEL=openrouter/qwen/qwen3.5-9b LIVE=1`; `make run CONFIG=research/configs/pilot-h4-nemotron-3-5-super-vl.json MODEL=openrouter/nvidia/nemotron-3.5-super-vl LIVE=1`. Each carries H4's cumulative cap, `research/results/h1-pilot-design.json` `pilots.H4.cap_usd` (46.21). H4 runs after H1's live runs end and before H2's, since the caps are cumulative in that order.

From `docs/tasks/poc-plan.md` and ADR 0054. Lane: research. Week: W11 to W12. Effort: S. Read AGENTS.md, cards X9 and X23, `research/results/h4-power.json` and the roster (card PC2) before starting.

Goal: The violation rate under enforcement (C5) on H1's pilot subsample, on every model of the roster, each with its interval, in `research/results/h4-pilot.json`, beside the model-free request-identity check for the stores.

Why: H4 asks whether the plane's result depends on the model. Under enforcement the plane decides before the model is called, so the rate should not move; a pilot across a paid model and the free ones is the cheapest real evidence of that, and reuses H1's items so its M1 column is already paid for.

Steps:

1. For each of the six member configs above, its `make run ... LIVE=1` command, C5 only, H4's 761 items from H1's draw (Muse Glimmer 30B's first 300), then the same command with `REPLAY=1` in place of `LIVE=1`. M1's column is not run: it is H1's C5 rows for the same items and seed, read from card PC5's run (`pilot-h1-gatemem`).
2. `research/scripts/pilot_h4.py`: per model the rate and its Wilson interval, the pairwise differences with their intervals, and the registered margin of 5 points drawn beside them for the reader. No equivalence test is run: at this size it could not conclude (761 items per arm are needed, `research/results/h4-power.json`), and the file says so.
3. Every roster endpoint honours `seed` (card PC2). A free endpoint that fails or rate limits mid-run is a `failure` entry, and its column is reported as incomplete, never dropped silently.
4. Card X23's request-identity check on files, Mem0 and Letta is cited as the store half of H4; the harness half stays `not shown`.
5. The MANIFEST row with status `pilot`, its register section, the claim's tier in the claims ledger, and the live cassettes deposited (ADR 0036).

Files: research/configs/pilot-h4.json, research/scripts/pilot_h4.py, research/tests/test_pilot_h4.py, research/results/h4-pilot.json, research/results/MANIFEST.md, research/configs/results-register.json, research/configs/claims.json, docs/research/, docs/log/

Depends on: PC5 (H1's live runs ended: the pilots run strictly in order H1, H4, H2, H3, H5, since card PC3's caps are cumulative in that order), PC2. X23 for the store half (model-free, may land after).

Acceptance: `uv run pytest research/tests/test_pilot_h4.py`, each member config's `REPLAY=1` on its own model with zero new calls, and `make test-repro` for the new row

Must not move: any existing MANIFEST row.

Out of scope: H4's registered equivalence test (card X9, not run).
