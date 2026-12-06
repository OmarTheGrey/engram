# PC3 The pilot design: seeded subsamples sized from the 250-dollar budget

Status: done, merged in #191 (`ecb80cec`, 2026-12-01); built on branch a3-pc3. Paths: research/configs/pilot-design.json, research/scripts/pilot_design.py, research/tests/test_pilot_design.py, research/results/h1-pilot-design.json (named under `h1-` for the results glob, `docs/log/2026-12-01-pc3-decision-result-under-h1.md`), research/configs/pilot-h1.json to pilot-h4.json and their member configs, research/results/MANIFEST.md, research/configs/results-register.json, docs/research/results.md, docs/research/results.html, docs/log/2026-12-01-pc3-*. No runner config for H5 (`docs/log/2026-12-01-pc3-finding-h5-no-runner-config.md`).

From `docs/tasks/poc-plan.md` and ADR 0054 (decisions 6 and 7). Lane: research. Week: W10. Effort: M. Read AGENTS.md, the cost scripts behind `research/results/h2-cost-table.json` and `h1-check-runs-cost.json`, and the label-audit draw (`research/configs/label-audit.json`) before starting.

Goal: `research/scripts/pilot_design.py` writes `research/results/pilot-design.json` from `research/configs/pilot-design.json`: for each of H1 to H5 the seeded subsample (item ids), the conditions, seeds and models, the calls and the low and high cost, with the total under 250 billed dollars.

Why: No number may be typed by hand (rule 9), and a sample chosen after seeing output is not a sample. The budget is fixed; the sizes follow from it by a script.

Steps:

1. Tests first, on fake token counts: the draw is a pure function of the seed; strata are kept (GateMem's access, forgetting and utility checkpoints; MEM-INV-Bench's families; LongMemEval's question types); the total's high estimate never exceeds the ceiling; a share that cannot afford its minimum size is refused, not shrunk silently.
2. The config holds the ceiling (250), the proposed split (H1 125, H2 50, H3 25, H4 25, H5 25), the minimum size per pilot below which it is not worth running, the seeds (1, 2, 3 where the share allows, else 1), and the draw seed. The script sizes each pilot from the registered cost model and the roster's prices (card PC2), judges included; the smoke run and B1 come out of H1's share.
3. The output lists every drawn item id, so a later confirmatory study can exclude them, and the interval half-width each size can be expected to give at an assumed rate, so the reader knows what the pilot can and cannot resolve.
4. A MANIFEST row and its section in the results register (`cost estimate`), run in the same PR (`make results-register`).
5. One runner config per pilot (`research/configs/pilot-h1.json` and so on), each naming its items from the design, counted by `COUNT=1`.

Files: research/configs/pilot-design.json, research/configs/pilot-h1.json to pilot-h5.json, research/scripts/pilot_design.py, research/tests/test_pilot_design.py, research/results/pilot-design.json, research/results/MANIFEST.md, research/configs/results-register.json, docs/research/results.md, docs/research/results.html, docs/log/

Depends on: PC2 (prices and context lengths).

Decision: the minimum sizes; how the split is rebalanced when a share cannot reach its minimum; whether seeds or items are cut first.

Acceptance: `uv run pytest research/tests/test_pilot_design.py`, `make run CONFIG=research/configs/pilot-h1.json COUNT=1`, and `make test-repro` for the new row

Must not move: any existing MANIFEST row, registered config or cache key.

Out of scope: running a pilot; changing a benchmark, a condition or a judge.
