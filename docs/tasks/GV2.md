# GV2 The latency harness: the guard call timed per stage, at four sizes, on two backends, under concurrency

Status: not started. Paths: packages/core/bench/plane-overhead.ts, packages/core/bench/workload.ts, packages/core/bench/guard.ts (new), research/scripts/perf_budget.py, research/configs/perf-budget.json, research/tests/test_perf_budget.py, research/results/h2-perf-budget-samples.jsonl, research/results/h2-perf-budget.json, research/results/MANIFEST.md, docs/architecture.md, Makefile, AGENTS.md, CLAUDE.md, docs/log/.

From `docs/tasks/govern-plan.md`, phase 0, card 2 of 30 (ADR 0072, decisions 11 and 16, item 1; plan section 3, goal 2, and section 5's stage shares). Lane: research. Phase: 0. Effort: M. Read AGENTS.md, the plan and ADR 0072 before starting, then card X15 (`docs/tasks/X15.md`), `docs/architecture.md` ("Latency budget") and `research/scripts/perf_budget.py`.

Goal: the plane-overhead suite (`packages/core/bench/plane-overhead.ts`, tinybench) times card GV1's guard call per stage, at 1,000, 10,000 and 100,000 items in reach and, for the indexed fetch alone, 1,000,000; on SQLite and on embedded Postgres; with 1, 4 and 16 concurrent askers. `research/scripts/perf_budget.py` and `research/configs/perf-budget.json` take the new budget table (the guard's added time at p50 and p99, per stage and in all, against the proposed service level of 10 ms at the median and 50 ms at p99 with 100,000 items in reach). `docs/architecture.md`, "Latency budget", is rewritten as a proposal for the lead. The committed samples and `research/results/h2-perf-budget.json` are remeasured by the script, never typed.

Why: the feedback asks for under 50 ms and a balance between latency and accuracy (F4); a service level nobody measures is a wish. Card X15 measured a read and a write; the guard path needs its own table, per stage, so cards GV3 to GV8 can each show which stage they moved. The plan's section 5 gives each stage a proposed share of the 50 ms.

Steps:

1. Tests first. `research/tests/test_perf_budget.py` gains cases for the new table: a guard cell's p50 and p99 per stage, a cell not run (the 1,000,000-item fetch before card GV3's index exists is reported `not run`, never as a number), the Postgres cells beside the SQLite ones, the concurrency cells, and the verdict `met` judged only on the guard's own added time (the fake adapter, as card X15 judged). See each fail first.
2. `packages/core/bench/guard.ts` and `workload.ts`: a seeded population of each size, the asker a member of scopes holding the stated share of items, a fixed question set; each cell on its own copy of a freshly populated store, as card X15's cells are; the guard's stage timings from card GV1's timer; query counts and rows read per call recorded beside each sample, so a rerun on another machine compares counts exactly and times only within its band.
3. `perf_budget.py` and `perf-budget.json`: the budget block for the guard (sizes, backends, concurrency, the proposed levels, each stage's proposed share from the plan's section 5), the per-cell band and the aggregate band for `CHECK=1`; the old read and write cells kept, so `make perf-budget` still regenerates the result byte for byte from the committed samples.
4. `make perf-budget MEASURE=1` on the reference machine (the card states which, its load and Node version, as card X15 did), the samples committed, `make perf-budget`, `make test-repro` on the row, the MANIFEST row's sha256 updated by the script, `make results-register` and `make results-page`.
5. `docs/architecture.md`, "Latency budget": the guard's table, every figure read from `research/results/h2-perf-budget.json`, marked proposed for the lead (ADR 0072 decision 16, item 1), with what is measured, on which machine, and what it does not cover (the store's own search, the model's time to its first token).
6. AGENTS.md and CLAUDE.md: the `make perf-budget` line names the guard cells. Log entries, a `measurement` entry for the row.

Absorbs: nothing.

Files: packages/core/bench/plane-overhead.ts, packages/core/bench/workload.ts, packages/core/bench/guard.ts (new), packages/core/bench/count.ts, research/scripts/perf_budget.py, research/configs/perf-budget.json, research/tests/test_perf_budget.py, research/results/h2-perf-budget-samples.jsonl and research/results/h2-perf-budget.json (by `make perf-budget MEASURE=1` and `make perf-budget` only), research/results/MANIFEST.md, research/configs/results-register.json, docs/research/results.md and docs/research/results.html (by their scripts only), docs/architecture.md, Makefile, AGENTS.md, CLAUDE.md, docs/log/.

MCP (plan rule 8): none. A measurement, not a capability; card GV23's `memory_guard_stats` reads the budget table this card writes.

Depends on: GV1.

Decision: none beyond ADR 0072; the service level stays proposed until the lead accepts it.

Acceptance: `uv run pytest research/tests/test_perf_budget.py`, then `make perf-budget` (regenerates `research/results/h2-perf-budget.json` byte for byte from the committed samples) and `make test-repro` on its row.

How it is shown offline, and what it needs: `make perf-budget` from the committed samples, no model, no network; `MEASURE=1` reruns the suite on the machine at hand in about the time card X15 stated plus the new cells, which the card measures and states.

How it stays governed: the suite calls the guard through `Plane.guard`; it times, and changes no decision.

Risks: the 100,000-item cells on the present path may take minutes per cell; the card caps the timed calls per cell and states the resolution of each p99 (card X15: "each p99 there lies between the two largest samples"). A shared machine adds noise; the counts are the exact comparison, the times are banded.

Guard: plan section 4, rule 7, the second case: decisions byte for byte unchanged. No code under `packages/core/src` changes; the suite is under `packages/core/bench`. The MANIFEST row of `research/results/h2-perf-budget.json` moves as this card names, with a `measurement` entry. Rerun before the pull request: each of the 14 configs in the Makefile's `RUNNER_FIXTURES` replayed (`make run CONFIG=research/configs/<name>.json`, a cassette miss an error, zero new calls) and `make bench BENCH=gatemem`.

Out of scope: any speed-up (GV3 to GV6); a cloud database (GV21); load and soak (GV22).
