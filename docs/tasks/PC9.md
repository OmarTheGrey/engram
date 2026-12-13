# PC9 H5's pilot, and the read-out of all five

Card PC12 (2026-12-13): the paid run is the last step. H5 has no interim config until its harness card writes its registered config; then an interim copy that fits 2,500 free requests under the registered replay gate is added to `research/configs/interim/manifest.json`, or a recorded reason that none fits; its user simulator follows the interim judge, Nemotron 3.5 Super VL (free), as the paid simulator follows the paid judge. This card's paid run is the last of the window of 1 to 14 February 2027, after gate D, and the first cut if the credit ends before a top-up; the read-out of all five reports each interim row in its own section, never pooled with a paid row.

Card PC11 (2026-12-13): H5 stays a pilot and runs (the lead's "run h5"), its agent M1 Qwen4-35B-A3B, its simulator the roster's judge slot, DeepSeek V4.1 Flash 1017 at `cohere/fp8` (card PC11's review, amending the lead's answer that named terra), cap 70.21; since no roster role records what tau2 sends its simulator (card PC11's review removed the `user_simulator` role), the harness must check the simulator's sent parameters against the judge's pinned endpoint, `cohere/fp8`, before H5's first live call. And the live runs are the project's last stage, with no fixed date (the lead's words of 2026-12-13, "we keep the testing to thew last stage of the project as we did before for max work concurrency and best results"); card PC12 sets the gates' new dates and order and the interim checks without a paid model, after card PC11. Immediately before the first live call the listings are read again and the design rerun (`research/scripts/pilot_design.py --write-configs`), as the price check enforces. Where this card names a date, the roster of 2026-12-07, terra as judge, three seeds or card PC10's figures, card PC11 supersedes it.

Status: planned, proof-of-concept programme (2026-11-29). Card H5P's proposed values were approved on 2026-12-03 by card LD3, the orchestrating session under the lead's instruction of that day, "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me" (`docs/tasks/H5P.md`, its verdict column; row 13 changed: the power simulation is no precondition of this pilot). Until 2026-12-03: H5's half waited on the lead's reading of card H5P's proposed values.

Note of card PC1 (2026-12-01): Gate D is restated for the pilots by the lead's answer of 2026-12-01, "Restate for pilots" (`docs/tasks/lead-decisions.md`): at the end of week 16, 24 January 2027, each of the five pilot tables exists or a not-shown reason is recorded for it, the claims ledger is current, and both product profiles, Knowledge and Twin, are in daily use with zero recorded violations. This card's read-out checks the first two.

From `docs/tasks/poc-plan.md` and ADR 0054. Lane: research, with the product lane for the README. Week: W12 to W13. Effort: M. Read AGENTS.md, cards H5P, D2, D3, D4, X11 and B11, and `make bench BENCH=tau2` before starting.

Goal: H5's question at pilot size, then one read-out of the whole programme: task success on the drawn tau2-bench airline tasks under no procedural memory (C1), procedures admitted without governance (C2) and procedures admitted by the replay gate (C5), on M1, in `research/results/h5-pilot.json`; and the results register, results page, claims ledger, README and briefing all saying what the five pilots showed and at what strength.

Why: H5 is the only question about Distill, and tau2-bench is already wired through the cassette proxy at fixture size (card B11). The read-out is what turns five small tables into the thesis's evidence chapter without overstating any of them.

Steps:

1. H5's pilot: induce procedures live on the induction split (card D2's method, the live half of card X11 at pilot size), admit them through `Plane.promote`'s replay gate, then run the drawn test tasks under C1, C2 and C5. tau2's own reward and its database check are reported apart, as B11 does. Proposed: the airline split only at pilot size, the retail split named as not run. Any user simulator the harness needs is a paid model and comes out of H5's share (question 5 of `docs/tasks/poc-plan.md`).
2. `research/scripts/pilot_h5.py`: success per condition with Wilson intervals, C5 minus C2 with its interval, the count of procedures induced, admitted and refused, and each refusal's reason.
3. If H5P's values are not approved in time, or the share cannot afford the induction, H5 is recorded as `not shown` with the reason, and the read-out goes ahead with four.
4. The read-out: `make results-register` and `make results-page` with the `pilot` rows under their own heading; `make claims-ledger`; README.md's status section; the supervisor briefing; a `milestone` entry naming the total billed spend against the 250-dollar ceiling from the ledgers; the pilots' live cassettes deposited (ADR 0036).
5. The thesis drafts (`make thesis`): the evaluation chapter's structure follows the tiers, and the limitations chapter states that no confirmatory test was run.
6. Before step 1, tau2-bench's label audit (the lead's answer of 2026-12-01 to card ADRC's question 3, "Audit both before their pilots"), with the GateMem audit's seeded draw and reject quorum: a kit for tau2 (a config with a fixed seed, the draw record, and the procedure's tau2 section in `docs/research/label-audit.md`) draws 50 airline tasks, or takes every airline task when there are fewer; the three members audit them, an item rejected when at least two of the three reject it, the stop and its rule as for GateMem; the result and any rejected items go into the pre-registration's Benchmarks section, and the audit is added to `pilots.H5.preconditions` in `research/configs/pilot-design.json` (its MANIFEST row regenerated in the same PR). Not needed before the tag.

Files: research/configs/pilot-h5.json, research/scripts/pilot_h5.py, research/tests/test_pilot_h5.py, research/results/h5-pilot.json, research/results/MANIFEST.md, research/configs/results-register.json, research/configs/claims.json, README.md, docs/research/, research/thesis/drafts/, docs/log/

Depends on: tau2-bench's label audit (step 6), done before the first session. PC8 (H3's live runs ended: the pilots run strictly in order H1, H4, H2, H3, H5, since card PC3's caps are cumulative in that order), and so PC5 to PC8; H5P's approval for H5's half (given on 2026-12-03 by card LD3); the H5 harness card that card H5P names as not yet written, whose tau2 path records every call into the spend root and checks H5's cap, 249.87, before any live call.

Decision: whether tau2's audit draw must hold the 20 airline test tasks the pilot evaluates on, or draws from every airline task (step 6).

Acceptance: `uv run pytest research/tests/test_pilot_h5.py`, `REPLAY=1` with zero new calls, `make results-register CHECK=1`, `make claims-ledger CHECK=1`, and `make test-repro`

Must not move: any existing MANIFEST row.

Out of scope: H5 at registered size (card X11, not run); a recorded demonstration video, which is the README card's.
