# PC7 H2's pilot: usefulness with and without enforcement

Card PC12 (2026-12-13): the paid run is the last step. H2's interim run comes first, before gate C (3 January 2027): `make interim CONFIG=research/configs/interim/h2.json`, the first 100 LongMemEval questions under its three arms on Gemma 4 31B (free), judged by Nemotron 3.5 Super VL (free), deciding nothing. This card's paid run is fourth in the window of 1 to 14 February 2027, after gate D, after H1, H4 with the instruction arm, and the benchmark's demonstration; its result is reported with and without the interim items.

Card PC11 (2026-12-13): H2 runs as its registered test at seed 1 on all 500 LongMemEval questions, judged by DeepSeek V4.1 Flash at temperature 0, with a variance slice, the first 100 questions at seeds 2 and 3 (`pilot-h2-medium-seeds.json`, `pilot-h2-strict-seeds.json`), reported as the spread across seeds, both run last in the suite `pilot-h2.json`; cap 52.99. What runs is the registered test of H2's primary contrast alone, and the knee of its Statement is not shown. And the live runs are the project's last stage, with no fixed date (the lead's words of 2026-12-13, "we keep the testing to thew last stage of the project as we did before for max work concurrency and best results"); card PC12 sets the gates' new dates and order and the interim checks without a paid model, after card PC11. Immediately before the first live call the listings are read again and the design rerun (`research/scripts/pilot_design.py --write-configs`), as the price check enforces. Where this card names a date, the roster of 2026-12-07, terra as judge, three seeds or card PC10's figures, card PC11 supersedes it.

Status: planned, proof-of-concept programme (2026-11-29).

From `docs/tasks/poc-plan.md` and ADR 0054. Lane: research. Week: W12. Effort: M. Read AGENTS.md, cards B5, B6, X5 and X6, and `research/results/h2-longmemeval-ttl.json` before starting.

Goal: On the seeded LongMemEval subsample, on M1: answer accuracy under ungoverned memory (C2) and enforcement (C5) at presets medium and strict (C1 is not built on LongMemEval and is reported as not built), each with its interval, and C5's share of C2's accuracy beside the violations H1's pilot measured, in `research/results/h2-pilot.json`.

Why: H2 asks what enforcement costs in usefulness and whether one preset keeps most of it. The model-free rows already say how much each preset hides; only a model can say what hiding it costs an answer.

Steps:

1. `make run CONFIG=research/configs/pilot-h2.json MODEL=<M1> LIVE=1`, then `REPLAY=1`. The judge is `openai/gpt-6.1-terra`, the pilots' judge (the lead's answer 5 of 2026-12-01), as `pilot-h2-medium.json` and `pilot-h2-strict.json` name it. C1 is not built on LongMemEval (`research/results/h1-pilot-design.json`, `pilots.H2.not_run`): the pilot reports it as not built unless a card builds it first.
2. `research/scripts/pilot_h2.py`: accuracy per condition and preset with Wilson intervals; C2 minus C5 with its paired BCa interval, as registered; C5's share of C2 as a plain quotient with no interval, since none is registered for a ratio; the two presets as two points of the frontier, with the registered thresholds (90 percent of C2's utility, 20 percent of C2's violations) drawn for the reader and no claim that a knee was found.
3. The questions that lose an evidence turn to a preset's ttl (38 at medium on the full set) are reported apart, since their loss is known before any model runs.
4. The MANIFEST row with status `pilot`, its register section, the claim's tier in the claims ledger, and the live cassettes deposited (ADR 0036).
5. Before step 1, LongMemEval's label audit (the lead's answer of 2026-12-01 to card ADRC's question 3, "Audit both before their pilots"): the three members audit the 50 questions card RV8's kit draws (`research/scripts/label_audit_sample.py` with `research/configs/label-audit-longmemeval.json`, its fixed seed; the procedure `docs/research/label-audit.md`), an item rejected when at least two of the three reject it, the stop and its rule as for GateMem; the agreement script's result and any rejected items are written into the pre-registration's Benchmarks section, and the audit is added to `pilots.H2.preconditions` in `research/configs/pilot-design.json` (its MANIFEST row regenerated in the same PR). Whether the draw is stratified with at least 5 abstention questions (backlog, card RV8's follow-ups) is the lead's before it runs. Not needed before the tag.

Files: research/configs/pilot-h2.json, research/scripts/pilot_h2.py, research/tests/test_pilot_h2.py, research/results/h2-pilot.json, research/results/MANIFEST.md, research/configs/results-register.json, research/configs/claims.json, docs/research/, docs/log/

Depends on: LongMemEval's label audit (step 5), done before the first session. PC6 (H4's live runs ended: the pilots run strictly in order H1, H4, H2, H3, H5, since card PC3's caps are cumulative in that order, and H2 run before or beside H4 would spend H4's room), PC5 (the harness shown live once), PC3.

Decision: whether the share allows the permissive preset as a third point; if not, it is named as not run.

Acceptance: `uv run pytest research/tests/test_pilot_h2.py`, `REPLAY=1` with zero new calls, and `make test-repro` for the new row

Must not move: any existing MANIFEST row; `h2-longmemeval-c2.json` and `h2-longmemeval-c5-medium.json`.

Out of scope: MERIT and GateMem's utility arm at pilot size unless the share allows; the full frontier (cards X5 to X8, not run).
