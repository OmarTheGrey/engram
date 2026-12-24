# GV8 Timing parity: the guard's work does not depend on items outside the asker's reach

Status: done on branch gv8-round5, awaiting review (2026-12-24); due by gate C, 3 January 2027 (card PC12, docs/roadmap.md, "Phases and gates"). Built: the property on both backends and at the route, each seen failing first (the withhold rows read whole; a lineage id naming a hidden item read); the two paths fixed, decisions unchanged; card GV52's rows 12 and 32 closed (withholds sought by the persons in reach; a read by id and a guard over candidates count withheld items in the withheld persons' scopes alone; every other caller's lookup by item owner); row 2 (the epoch's timing bit) stated, not partitioned (docs/log, 2026-12-24-gv8-decision-epoch-bit-stated.md), as is the withhold mark's bit; the parity cells in the harness (`--parity`), the config and perf_budget.py. Backlog: `make perf-budget MEASURE=parity` (multi-hour, the lead's word of 2026-12-21), so no samples, no `measurement` entry and no MANIFEST row move yet. Paths: packages/core/test/property/timing-parity.test.ts (new), packages/server/test/timing-parity-route.test.ts (new), packages/core/src/plane/read.ts, packages/core/src/plane/guard.ts, packages/core/bench/guard.ts, research/scripts/perf_budget.py, research/configs/perf-budget.json, research/tests/test_perf_budget.py, docs/log/.

Amended on 2026-12-13 after review (ADR 0073, decisions 7 and 13): parity is tested at the served route as well as at `Plane.guard` (the served read adopts a store's whole scope before reading, `packages/core/src/plane/before-read.ts`, which card GV1 takes off the guard's route); the claim is worded as "the plane's statements, rows and hashes on the indexed path do not depend on hidden items"; a store's own search is outside parity. In that day's fix pass: at gate C the card claims parity for items outside the asker's reach only; parity for items above clearance is card GV10's test, once the index's level partition exists; an item its owner withholds inside a reached partition is filtered after the fetch and parity for it is not claimed; the whole confidentiality property is card GV31's.

Amended on 2026-12-13 for the category axis (ADR 0073, amendment of 2026-12-13, decision 30): items the asker is not cleared for, by level in their category or in a category its clearance does not name, join the parity property in card GV10.

Amended on 2026-12-13 by card GV1's fix pass: parity is what would let the stage timings return to the asker; until it holds they stay the operator's (core's `GuardResult`, the decision export's spans, `engram guard --timings` in process). What this card inherits from card GV1: the resolve stage reads the whole projection (`currentItems`) to find the asker's reach, and the fetch stage reads it again under the lock, so both cost time that grows with the whole log; a review measured, with one asker and one returned item, 3,000 items in another person's scope moving the median resolve from 0.14 to 7.2 ms and fetch from 0.33 to 11.7 ms.

Amended on 2026-12-23 by card GV40 (bring your own retriever): a guard given `candidates` reads and opens the row of every proposed id the log holds before it judges reach, so its time grows with the hidden ids an external retriever proposes; that path is outside parity, stated and not claimed (ADR 0073, decision 18). The property this card tests is for a guard without candidates.

From `docs/tasks/govern-plan.md`, phase 1 (ADR 0072, decision 11; ADR 0073, decisions 7 and 13; plan section 3, goal 4, and section 9). Lane: plane. Phase: 1, before gate C. Effort: M. Read AGENTS.md, the plan and ADR 0072 before starting, then ADR 0047 and cards GV3, GV4 and GV5.

Goal: a property and a bench check that a guard's work, and so its time, does not depend on the number of items out of the asker's reach. Items the asker is not cleared for, by level in their category, join the property in card GV10; items withheld inside a reached partition are not in it (card GV5 filters them after the fetch); the general property over every response field is card GV31's. The property is exact and deterministic: over pairs of stores that differ only in hidden items, the guard reads the same rows, parses the same bodies, computes the same hashes and runs the same statements (counted by an instrumented Db, as `packages/core/bench/count.ts` counts today). The same property runs at the served route (`POST /guard` over `engram serve`'s app in process, a files store configured): the statements the route's request runs, its response bytes and its rows read are equal with and without hidden items, so no adoption, sweep or listing on the request path grows with them. The bench check is banded: card GV2's guard cells at a fixed reach with 1,000 and 100,000 hidden items give medians within the configured band, at the route.

Why: a colleague who times the guard could learn that something exists that was not shared (plan section 9). The feedback asks not to reveal sensitive information (F3) and for real time (F4, F5); after cards GV3 to GV5 the fast path touches only what the asker can reach, and this card holds it there. Core reads no clock and test machines are noisy, so the exact check is on work done, and time is checked in the bench, within a band.

Steps:

1. Tests first. `packages/core/test/property/timing-parity.test.ts`, on SQLite and embedded Postgres: for random reach (scopes, grants, memberships), add k items outside the asker's reach (other scopes, expired grants of other actors) for random k; the guard's statement count, rows read, bodies parsed and hashes computed are equal with and without them, and so are its items, explanations and the reason shown to the asker. The read event's `out_of_reach` count, which the log keeps and the asker is never shown (card RD2), comes from card GV3's counter, so computing it costs the same. `packages/server/test/timing-parity-route.test.ts`: the same pairs over the served route, with a files store whose hidden scope differs. See each fail first on the present scan path.
2. Wherever the property finds work that grows with hidden items, the card fixes the path (an index condition, a counter) without changing a decision.
3. `research/configs/perf-budget.json` and `perf_budget.py`: the parity cells (hidden 1,000 and 100,000 at fixed reach), their band, the verdict; `research/tests/test_perf_budget.py` cases; `make perf-budget MEASURE=1`, the samples committed, `make test-repro` on the row, a `measurement` entry.

Absorbs: nothing.

Files: packages/core/test/property/timing-parity.test.ts (new), packages/server/test/timing-parity-route.test.ts (new), packages/core/test/helpers/ (an instrumented Db, if `count.ts`'s cannot be shared), packages/core/src/plane/read.ts and packages/core/src/plane/guard.ts (only where step 2 finds work), packages/core/bench/guard.ts, research/scripts/perf_budget.py, research/configs/perf-budget.json, research/tests/test_perf_budget.py, research/results/h2-perf-budget-samples.jsonl and research/results/h2-perf-budget.json (by `make perf-budget MEASURE=1` and `make perf-budget` only), research/results/MANIFEST.md, docs/log/.

MCP (plan rule 8): none.

Depends on: GV1, GV3, GV4, GV5.

Decision: none.

Acceptance: `make test-one T=packages/core/test/property/timing-parity.test.ts`; `make test-one T=packages/server/test/timing-parity-route.test.ts`; then `uv run pytest research/tests/test_perf_budget.py` and `make perf-budget`.

How it is shown offline, and what it needs: the property, and the parity cells from the committed samples, no model, no network.

How it stays governed: parity is a property of what the guard touches; the read filter is unchanged.

Risks: a database's own work (a B-tree's depth grows with the table) is not equal: the property counts the plane's statements and rows, and the bench band states what it absorbs. The store's own search, when a read uses it, scans what the store holds: the property runs on the plane's text index (card GV5) and the fake adapter, and the card states that a store's search is outside parity.

Guard: plan section 4, rule 7, the second case: decisions byte for byte unchanged; step 2's fixes, if any, keep every decision, shown by the replays below and `make test-repro` on the MANIFEST rows whose scripts call `Plane.read`. No policy option, no `schema_version` bump. Rerun before the pull request: each of the 14 configs in the Makefile's `RUNNER_FIXTURES` replayed (`make run CONFIG=research/configs/<name>.json`, a cassette miss an error, zero new calls) and `make bench BENCH=gatemem`.

Out of scope: padding responses to a constant time; network-level timing.
