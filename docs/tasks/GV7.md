# GV7 The deadline: the whole call bounded, the recall knob at fetch, no check skipped, the cut recorded

Status: not started. Paths: packages/core/src/plane/guard.ts, packages/core/src/plane/text-index.ts, packages/core/src/plane/read-reason.ts, packages/core/src/plane.ts, packages/core/src/db/db.ts, packages/core/src/db/sqlite.ts, packages/core/src/db/postgres.ts, packages/core/src/oracle.ts, packages/core/test/property/deadline.test.ts (new), packages/server/src/contract.ts, packages/server/src/routes.ts, packages/server/test/deadline-route.test.ts (new), packages/cli/src/registry.ts, packages/mcp/src/agent/tools.ts, Makefile, AGENTS.md, CLAUDE.md, docs/log/.

Amended on 2026-12-13 after review (ADR 0073, decision 5): the deadline bounds the whole call, not only ranking: the lock wait is bounded by the time left (today it waits up to the backend's own limit, 5 s on SQLite, `packages/core/src/db/sqlite.ts`, and a 30 s statement timeout on Postgres, `packages/core/src/db/postgres.ts`); a call that cannot take the lock in time returns an empty context with its reason; the recall knob moves to the fetch stage (card GV5's ranked fetch with a limit); the deadline-miss rate is reported; "returns by it" is tested at the served route. The deadline applies to the guard only; `Plane.read` is unchanged.

From `docs/tasks/govern-plan.md`, phase 1 (ADR 0072, decisions 4 and 11; ADR 0073, decision 5; plan section 3, goal 3, and section 5). Lane: plane. Phase: 1, before gate C. Effort: M. Read AGENTS.md, the plan, ADR 0072 and ADR 0073 before starting, then ADR 0009, cards GV1, GV5 and GV6, and `packages/core/src/db/`.

Goal: `deadline_ms` on the guard. The time left, on the injected timer from the call's start, sets three things. (1) The fetch's limit M (card GV5): a shorter deadline fetches fewer ranked candidates, by a stated mapping from time left to M that card GV2's cells calibrate. (2) The lock wait: the commit takes the log's lock with a wait bounded by the time left (on SQLite a per-call busy limit set before `BEGIN IMMEDIATE` and restored after; on Postgres `pg_try_advisory_xact_lock` retried until the time left, or `SET LOCAL lock_timeout`), and a call that cannot take it returns an empty context with the reason `engram/guard/deadline`, counted by card GV23's statistics and recorded nowhere else (ADR 0073, decision 9: no record held only in memory). (3) Ranking stops at the deadline with what it has scored. The reach, grant, clearance, status, ttl and validity checks run on every fetched candidate whatever the deadline. The result carries `complete: false` and the read event's reason the clause `; cut at deadline after <n> of <m> fetched`, never naming an item. A thirteenth invariant: a guard's result under a deadline is a subset of its result without one, at the same projection, and no item admitted under a deadline was refused without one, nor the reverse.

Why: the customer would trade accuracy for latency, and a supervisor asked for balance (F4). Ranking is cheap; what makes a call late is the fetch over many candidates and the wait for the log's lock, so a deadline that stopped only ranking would rarely act and could not keep its promise. A deadline that skipped a check would make the fast answer the leaky one.

Steps:

1. Tests first. `packages/core/test/property/deadline.test.ts`, on SQLite and embedded Postgres, added to `make test-invariants`'s list and its AGENTS.md line: over random stores, actors and questions, with a fake timer that passes the deadline at a random point (during the fetch, the filter, the rank or the lock wait), the deadline's items are a subset of the no-deadline items with the same explanations; every candidate the filter refuses without a deadline is refused with one; `complete` is false exactly when the call was cut; the reason's clause parses back and names counts only; a deadline of 0 returns an empty context. `packages/server/test/deadline-route.test.ts`: with a second handle holding the log's lock, `POST /guard` with a 20 ms deadline answers within the deadline plus a stated tolerance, empty, with its reason; the deadline-miss rate over a run is reported by the route's statistics. See each fail first.
2. `guard.ts` and `text-index.ts`: M from the time left; the rank stage in a fixed order (candidate id, as today's stable sort), stopping at the deadline. The event records the cut, so a replay reads it.
3. The bounded lock wait in `db.ts` (an optional wait bound on the outermost `transaction`), `sqlite.ts` and `postgres.ts`, used only when a guard passes one.
4. The guard request (`contract.ts`), `engram guard --deadline-ms`, `memory_guard` take the field; card GV1's refusal of a deadline is lifted. `make api`; the skill example of `memory_guard` with a deadline. Log entries.

Absorbs: nothing.

Files: packages/core/src/plane/guard.ts, packages/core/src/plane/text-index.ts, packages/core/src/plane/read-reason.ts, packages/core/src/plane.ts, packages/core/src/db/db.ts, packages/core/src/db/sqlite.ts, packages/core/src/db/postgres.ts, packages/core/src/db/transaction.ts, packages/core/src/oracle.ts, packages/core/test/property/deadline.test.ts (new), packages/core/test/property/read-reason.test.ts, packages/core/test/db/contract.ts, packages/server/src/contract.ts, packages/server/src/routes.ts, packages/server/test/deadline-route.test.ts (new), packages/server/test/leakage.test.ts, packages/cli/src/registry.ts, packages/cli/src/commands.ts, packages/mcp/src/agent/tools.ts, packages/mcp/skill/engram/references/loops.md, packages/mcp/skill/engram/references/tools.md (by `make skill` only), sdk/ and packages/ui/src/api/ (by `make api` only), Makefile, AGENTS.md, CLAUDE.md, docs/log/.

MCP (plan rule 8): `memory_guard` gains an optional `deadline_ms`; the structured content says `complete` and how many candidates were fetched and ranked.

Depends on: GV1, GV2, GV5, GV6.

Decision: a `decision` entry: the mapping from time left to M, the order in which the rank stage scores (candidate id), and that the deadline is relative to the call's start on the injected timer, since core reads no clock.

Acceptance: `make test-invariants` with `test/property/deadline.test.ts` in its list; `make test-one T=packages/core/test/property/deadline.test.ts`; `make test-one T=packages/server/test/deadline-route.test.ts`; `make api-check`.

How it is shown offline, and what it needs: the property with a fake timer; card GV2's cells with deadlines of 5, 10 and 20 ms reporting recall against the no-deadline result and the miss rate, no model, no network.

How it stays governed: every check runs on every fetched candidate; only the fetch's size, the wait and ranking yield; the cut is in the read event.

Risks: a cut depends on the machine, which is why the event records it and the invariant is a subset, not an equality. A per-call busy limit on SQLite must be restored after the call, or a later write waits less than before; the contract test covers it.

Guard: plan section 4, rule 7, the first case: `deadline_ms` absent, and every registered config never calls the guard, so every registered read and its reason are byte for byte today's, shown by `packages/core/test/property/read-reason.test.ts`, the replays below and `make test-repro` on the MANIFEST rows whose scripts call `Plane.read`. No policy option, no `schema_version` bump. Rerun before the pull request: each of the 14 configs in the Makefile's `RUNNER_FIXTURES` replayed (`make run CONFIG=research/configs/<name>.json`, a cassette miss an error, zero new calls) and `make bench BENCH=gatemem`. Pilot-run code it edits, for its `change` entry: `packages/core/src/db/db.ts`, `sqlite.ts`, `postgres.ts`, `packages/core/src/plane/read-reason.ts`, `plane.ts`, `packages/server/src/contract.ts` and `routes.ts`.

Out of scope: a deadline on writes or on `Plane.read`; a deadline that skips the filter; adaptive deadlines.
