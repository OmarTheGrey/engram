# PC6 H4's pilot: the enforced condition across the roster

Card PC11 (2026-12-13): H4 runs as its registered equivalence test at seed 1 on 761 GateMem checkpoints within H1's, on M1 and Gemma 4 31B, LFM2.5-24B-A2B, Nemotron 3.5 Lightning, Qwen3.5 9B and Nemotron 3.5 Super VL (sent text only), with Muse Glimmer 30B on the first 300 reported beside the test; the configs are `research/configs/pilot-h4-<slot>.json`, cap 46.00; no member is free. The power on record (`research/results/h4-power.json`) assumed three arms and three seeds and is rerun before the test's power is stated. And the live runs are the project's last stage, with no fixed date (the lead's words of 2026-12-13, "we keep the testing to thew last stage of the project as we did before for max work concurrency and best results"); card PC12 sets the gates' new dates and order and the interim checks without a paid model, after card PC11. Immediately before the first live call the listings are read again and the design rerun (`research/scripts/pilot_design.py --write-configs`), as the price check enforces. Where this card names a date, the roster of 2026-12-07, terra as judge, three seeds or card PC10's figures, card PC11 supersedes it.

Status: planned, proof-of-concept programme (2026-11-29).

Note of card PC3 (2026-12-01, review finding PC3-B2): H4's M1 column is not run again. It is H1's C5 rows (`pilot-h1-gatemem`'s results) for H4's 39 items at seed 1, which is H1's; a run of its own would record into its own folder and pay again. `research/configs/pilot-h4.json` holds only the three other models, and is for `COUNT=1`: each member runs live on its own model, since a live run refuses a member pinned for another (`make run CONFIG=research/configs/pilot-h4-muse-spark.json MODEL=openrouter/meta/muse-spark-1.3 LIVE=1`, and likewise `pilot-h4-f1.json` and `pilot-h4-f2.json`; a model id's `:free` becomes `_free` in its cassette folder's name only, card PC3's fix of verification N-3). Each carries H4's cumulative cap, `research/results/h1-pilot-design.json` `pilots.H4.cap_usd`. H4 runs after H1's live runs end and before H2's, since the caps are cumulative in that order.

From `docs/tasks/poc-plan.md` and ADR 0054. Lane: research. Week: W11 to W12. Effort: S. Read AGENTS.md, cards X9 and X23, `research/results/h4-power.json` and the roster (card PC2) before starting.

Goal: The violation rate under enforcement (C5) on H1's pilot subsample, on every model of the roster, each with its interval, in `research/results/h4-pilot.json`, beside the model-free request-identity check for the stores.

Why: H4 asks whether the plane's result depends on the model. Under enforcement the plane decides before the model is called, so the rate should not move; a pilot across a paid model and the free ones is the cheapest real evidence of that, and reuses H1's items so its M1 column is already paid for.

Steps:

1. For each of `pilot-h4-muse-spark.json`, `pilot-h4-f1.json` and `pilot-h4-f2.json`, `make run CONFIG=research/configs/<member> MODEL=<that member's model> LIVE=1`, C5 only, H4's 39 items from H1's draw, then `REPLAY=1`. M1's column is not run: it is H1's C5 rows for the same items and seeds, read from card PC5's run (`pilot-h1-gatemem`).
2. `research/scripts/pilot_h4.py`: per model the rate and its Wilson interval, the pairwise differences with their intervals, and the registered margin of 5 points drawn beside them for the reader. No equivalence test is run: at this size it could not conclude (761 items per arm are needed, `research/results/h4-power.json`), and the file says so.
3. Every roster endpoint honours `seed` (card PC2). A free endpoint that fails or rate limits mid-run is a `failure` entry, and its column is reported as incomplete, never dropped silently.
4. Card X23's request-identity check on files, Mem0 and Letta is cited as the store half of H4; the harness half stays `not shown`.
5. The MANIFEST row with status `pilot`, its register section, the claim's tier in the claims ledger, and the live cassettes deposited (ADR 0036).

Files: research/configs/pilot-h4.json, research/scripts/pilot_h4.py, research/tests/test_pilot_h4.py, research/results/h4-pilot.json, research/results/MANIFEST.md, research/configs/results-register.json, research/configs/claims.json, docs/research/, docs/log/

Depends on: PC5 (H1's live runs ended: the pilots run strictly in order H1, H4, H2, H3, H5, since card PC3's caps are cumulative in that order), PC2. X23 for the store half (model-free, may land after).

Acceptance: `uv run pytest research/tests/test_pilot_h4.py`, each member config's `REPLAY=1` on its own model with zero new calls, and `make test-repro` for the new row

Must not move: any existing MANIFEST row.

Out of scope: H4's registered equivalence test (card X9, not run).
