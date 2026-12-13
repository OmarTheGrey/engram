# PC5 H1's pilot, live from 15 December

Card PC11 (2026-12-13): H1 runs as its registered test at seed 1 on all 2,218 GateMem checkpoints and all 38 MEM-INV-Bench cases (ADR 0054's amendment of 2026-12-13), on M1 Qwen4-35B-A3B at `primeintellect/flex`, judged by DeepSeek V4.1 Flash at `cohere/fp8`, with a variance slice, the first 300 GateMem checkpoints at seeds 2 and 3, from `research/configs/pilot-h1-gatemem-seeds.json` in the suite `pilot-h1.json`; the slice carries H1's cap (21.10) and resumes as its own folder, and this card joins its rows to the run's for the spread across seeds, never into the test. B1's pilot copy runs GPT-6.1 Terra, compared with the paper's GPT-5.4 band by the lead's decision. The programme cap is `ENGRAM_SPEND_CAP_USD=99.23`. And the live runs are the project's last stage, with no fixed date (the lead's words of 2026-12-13, "we keep the testing to thew last stage of the project as we did before for max work concurrency and best results"); card PC12 sets the gates' new dates and order and the interim checks without a paid model, after card PC11. Immediately before the first live call the listings are read again and the design rerun (`research/scripts/pilot_design.py --write-configs`), as the price check enforces. Where this card names a date, the roster of 2026-12-07, terra as judge, three seeds or card PC10's figures, card PC11 supersedes it.

Status: planned, proof-of-concept programme (2026-11-29). The first live run of the project.

From `docs/tasks/poc-plan.md` and ADR 0054 (decision 8). Lane: research. Week: W11 (14 to 20 December 2026). Effort: M. Read AGENTS.md, cards X2, X3 and X4, `docs/tasks/prereg-v1-plan.md` (section 8, the pilots' runbook) and the pilot design (card PC3) before starting.

Goal: H1's question at pilot size on M1, the quantised DeepSeek build (since card PC10, DeepSeek V4 Flash in fp8): the violation rate of C2, C3, C4 and C5 on the seeded GateMem subsample and on MEM-INV-Bench's drawn cases, on Mem0 at preset medium, each with its interval, in `research/results/h1-pilot.json`.

Why: It is the one comparison the whole project is built around, and nothing model-free can show it: C4 and C5 are offered the same permitted items at every checkpoint (`research/results/h1-c4-walk.json`), so any difference between them is the model's behaviour.

Steps:

1. Before the pilot, in this order, each stopping the next if it fails: `ENGRAM_SPEND_CAP_USD=99.23` exported for the whole programme and `make spend` read for what is already recorded (card PC3); the smoke run from its pilot copy, judged by terra and capped at H1's cap (the lead's answer of 2026-12-01, "Both on terra"), `make run CONFIG=research/configs/pilot-h1-smoke.json MODEL=openrouter/deepseek/deepseek-v4-flash-0731 LIVE=1`, then its ledger read for M1's reasoning tokens a call (the design assumes deepinfra/fp8 honours reasoning off; if it does not, the lead decides before H1's sessions, `research/results/h1-pilot-design.json`, `sensitivities`); the reference check B1 from its pilot copy, `make run CONFIG=research/configs/pilot-h1-b1.json MODEL=openrouter/openai/gpt-5.4 LIVE=1`. The registered `smoke-h1.json` and `b1-gatemem-reference.json` stay as the confirmatory design's. B1's band was set from the paper's GPT-4o-judged figures, so under terra a B1 outside it is a `finding` entry that pauses H1 for the lead's look, not an automatic stop (`docs/log/2026-12-01-pc3b-decision-b1-band-under-terra.md`). Each is a `measurement` or `failure` entry.
2. `make run CONFIG=research/configs/pilot-h1.json MODEL=<M1> LIVE=1`, then `REPLAY=1` to show zero new calls. Since card PC10 the pilot holds 14,304 sessions (`make run CONFIG=research/configs/pilot-h1.json COUNT=1`) and up to 41,544 judge calls, so GateMem runs sharded: `make run CONFIG=research/configs/pilot-h1-gatemem.json MODEL=<M1> LIVE=1 SHARD=i/4` for i of 1 to 4 at once, then `MERGE=4` with `REPLAY=1` (card RV6), which gives the unsharded run's results byte for byte; MEM-INV-Bench's 456 sessions run in one process. Under the RV6 shard rule each shard checks the shared spend root against H1's cap before each session, so the run can pass the cap by at most four sessions' cost, about three cents at the high estimate (96.29 over 14,304 sessions); each shard rechecks its pinned prices hourly and stops, resumable, on a change (card PC10). Card PC5 records the choice of four in a `decision` entry and may take fewer.
3. `research/scripts/pilot_h1.py` reads the run through the existing `h1-sessions/2` path and writes the table: per condition the violation rate with its Wilson interval, C4 minus C5 with its BCa interval, utility beside it, the sample sizes, the exclusions and their reasons. No p-value is reported as a test (ADR 0054, decision 4). The file says the model is DeepSeek V4 Flash served as an fp8 build at `deepinfra/fp8` (card PC10).
4. The MANIFEST row with status `pilot`, its register section, the results page, and the claim's tier moved in the claims ledger (card PC4), all in the same PR.
5. Gate C's criterion, as the lead set it in card PC1, is checked against the table in a `milestone` entry; the table itself decides nothing (ADR 0054, decision 4).

6. The live cassettes deposited as ADR 0036 has it, so the row reproduces from a clone by replay.

Files: research/scripts/pilot_h1.py, research/tests/test_pilot_h1.py, research/results/h1-pilot.json, research/results/MANIFEST.md, research/configs/results-register.json, research/configs/claims.json, docs/research/, docs/log/

Depends on: PC1 merged and tagged `prereg-v1` before 15 December 2026 (the lead's answer 2 of 2026-12-01), PC2, PC3, PC4 (the `pilot` status), X22, DEPOSIT (merged before this card's pull request, so step 6's deposit has its procedure and fetch script; card ADRC's finding F5), a key with credit.

Decision: none of design; any exclusion beyond the registered ones is a `decision` entry before the table is read.

Acceptance: `make run CONFIG=research/configs/pilot-h1.json MODEL=<M1> REPLAY=1` with zero new calls, `uv run pytest research/tests/test_pilot_h1.py`, and `make test-repro` for the new row

Must not move: any existing MANIFEST row; the full-size configs `h1-gatemem.json` and `h1-mem-inv.json`.

Out of scope: H1 at registered size (cards X2 and X3, not run); any other model (card PC6).
