# GV6 Batched commit: decision events group-committed, no context released before its event commits

Status: not started. Paths: packages/core/src/plane/guard.ts, packages/core/src/plane/read.ts, packages/core/src/plane/batch.ts (new), packages/core/src/plane/queue.ts, packages/core/src/db/sqlite.ts, packages/core/src/db/postgres.ts, packages/core/test/unit/plane/batched-commit.test.ts (new), packages/core/test/property/stateful.test.ts, packages/server/src/workspace.ts, docs/log/.

From `docs/tasks/govern-plan.md`, phase 1, card 6 of 30 (ADR 0072, decisions 5, 6 and 11; plan section 5, stage 5, "Record", and section 8, "Read events"). Lane: plane. Phase: 1. Effort: L. Read AGENTS.md, the plan and ADR 0072 before starting, then ADR 0007's amendment of card E2.6 (the cross-handle lock), ADR 0024, `packages/core/src/plane/commit.ts` and `specs/README.md`.

Goal: under an option of the plane (`commit: { batch: { max_wait_ms, max_size } }`, absent by default), the read events of guard calls that arrive together are appended in one transaction: the batch is decided against one projection at one reach epoch (card GV4), and under the log's lock, if no reach-changing event appended since, every read event of the batch is appended and committed, and only then is each context released; if one did, the batch is decided again under the lock. A context never leaves before its event commits. The stateful model gains the crash windows a batch opens.

Why: at team scale reads outnumber writes (plan section 8), and today every read holds the log's write lock for its own transaction (`BEGIN IMMEDIATE` on SQLite, the advisory lock on Postgres; the comment in `filteredRead`), with one durable commit each. The plan's section 5 gives the record stage 8 ms of the 50 (F4); amortising the commit is how many askers meet it, and rule 5 of the plan says batching may amortise the commit, never skip it.

Steps:

1. Tests first. `packages/core/test/unit/plane/batched-commit.test.ts`, on SQLite and embedded Postgres: with the option, n concurrent guards produce n read events in one transaction, each with the items, explanations and reason the same guard has alone at the same projection; a write that lands between the batch's decision and its commit sends the batch back to be decided again, and no context reflects the projection before that write; a crash (an injected throw) after the decision and before the commit releases no context and leaves no event; a batch never waits past `max_wait_ms`. `packages/core/test/property/stateful.test.ts` gains batch operations and a crash window between decision and commit, judged by the oracle after each step. See each fail first.
2. `packages/core/src/plane/batch.ts`: the collector (calls arriving within the window, up to the size), the decision outside the lock against the snapshot and epoch, the commit under one transaction with the epoch check, as `commit.ts`'s basis check does for writes; a failed check redecides under the lock, never releases the stale decision.
3. `guard.ts` and the server's opener use it when the option is set; `Plane.read` without the option is today's path. Durable commit unchanged (WAL on SQLite, the backend's own on Postgres): a batch is one fsync, not none.
4. `specs/README.md`: a note that the Quint commit model does not yet model a read batch, with the property above as the check that stands in; log entries.

Absorbs: nothing.

Files: packages/core/src/plane/batch.ts (new), packages/core/src/plane/guard.ts, packages/core/src/plane/read.ts, packages/core/src/plane/queue.ts, packages/core/src/plane.ts, packages/core/src/db/sqlite.ts, packages/core/src/db/postgres.ts, packages/core/test/unit/plane/batched-commit.test.ts (new), packages/core/test/property/stateful.test.ts, packages/core/src/oracle.ts (batch steps only), packages/server/src/workspace.ts, specs/README.md, docs/log/.

MCP (plan rule 8): none; `memory_guard` answers as before, with its decision id committed before the answer is sent.

Depends on: GV2, GV4.

Decision: a `decision` entry: the batch window and size defaults for `engram serve`, and that a batch is decided at one epoch and redecided, never partly released, when the epoch moved.

Acceptance: `make test-one T=packages/core/test/unit/plane/batched-commit.test.ts`; then `make test-invariants` with the stateful model's batch steps.

How it is shown offline, and what it needs: the tests and card GV2's concurrency cells with the option, no model, no network.

How it stays governed: every context still has its own read event, committed before release (ADR 0072 decision 6); the read filter decides each call; a moved epoch sends the batch back.

Risks: a batch delays the first caller by up to the window; the option's defaults keep the window below the record stage's share. A redecision loop under a write storm: bounded by deciding the second time under the lock itself, so it cannot repeat.

Guard: plan section 4, rule 7, the first case: an option absent by default and in every registered run, so every registered read takes today's path, shown by the replays below and `make test-repro` on the MANIFEST rows whose scripts call `Plane.read`. No policy option, no `schema_version` bump. Rerun before the pull request: each of the 14 configs in the Makefile's `RUNNER_FIXTURES` replayed (`make run CONFIG=research/configs/<name>.json`, a cassette miss an error, zero new calls) and `make bench BENCH=gatemem`. Pilot-run code it edits, for its `change` entry: `packages/core/src/plane/read.ts`, `queue.ts`, `db/sqlite.ts`, `db/postgres.ts`.

Out of scope: batching writes; asynchronous commit of any kind.
