# GV3 Indexed projection: no whole-table read on a read or a write

Status: done, merged into post-dogfood as #337 (2026-12-21), with its follow-ups #338 to #340; its re-review's points closed by card GV49 (card GV49 corrected this line, 2026-12-23). Before the merge: done on branch gv3-indexed-projection (2026-12-14); its review's fix pass done (2026-12-21: findings 1 to 7 and the speed work closed), awaiting merge; due by gate C, 3 January 2027 (card PC12, docs/roadmap.md, "Phases and gates"). Paths: packages/core/src/db/migrate.ts, packages/core/src/events.ts, packages/core/src/plane/read.ts, packages/core/src/plane/write.ts, packages/core/src/plane/retention.ts, packages/core/src/side-tables.ts, packages/core/src/plane/offboard.ts, packages/core/test/unit/plane/indexed-projection.test.ts (new), packages/core/test/bench/count.test.ts, packages/core/test/db/, docs/tasks/backlog.md, docs/log/.

From `docs/tasks/govern-plan.md`, phase 1 (ADR 0072, decisions 7, 8 and 11; plan section 5: "every call reads whole tables"). Lane: plane. Phase: 1. Effort: L. Read AGENTS.md, the plan and ADR 0072 before starting, then ADR 0003, ADR 0024, ADR 0025 and card X15's backlog rows (`docs/tasks/backlog.md`, "Follow-ups from card X15 (2026-11-21)").

Goal: a read and a write touch only the rows they need. The item projection gains indexed columns (scope, owner, class, status, valid_from, valid_to, the ttl's expiry) and a grant index (holder, item, class, expiry), so the reachable set is two indexed queries, not `currentItems`; `retiredContent` (`packages/core/src/plane/write.ts`) reads retired items by an index on a keyed content digest; `enforceBudget` and `retentionUsage` (`packages/core/src/plane/retention.ts`) read counters a side table keeps as events append, instead of every item and every read event; the cold handle's head (`logHead`, `packages/core/src/plane/read.ts`) is one row kept at append. Every decision, event and reason is byte for byte what it was, and each call's query count and rows returned are bounded by what it returns, asserted, and every statement it runs is planned as an index seek (its review: rows returned, not rows read, are what a count measures; a plan test judges what is read).

Why: the feedback asks for under 50 ms (F4). The present read misses card X15's budget at 10,000 items because every call reads whole tables, a read hashes every reachable item three times, and an allowed write reads every read event in the log (`docs/architecture.md`, "Latency budget"; the three backlog rows of card X15). The plan's section 5 assigns this to the fetch stage.

Steps:

1. Tests first. `packages/core/test/unit/plane/indexed-projection.test.ts`, on SQLite and embedded Postgres: over a seeded log, every read, by-id read, narrowed read and write decides, explains and records byte for byte as the unindexed path (kept in the test as the oracle); the reachable set from the indexes equals `currentItems` filtered by `reachable` after every kind of event (write, update, promote, retire, evict, grant change, offboarding, adoption, withhold); the read event's `out_of_reach` count equals the unindexed count, read from a counter, not a scan; a projection rebuilt by `rebuild()` (`packages/core/src/events.ts`) equals the incremental one, columns, grant index and counters included. `packages/core/test/bench/count.test.ts`, which pins today's counts under finding X15-2, is rewritten to assert the new bounds: a read's rows read grow with what it returns and the asker's reach, never with the projection or the read history. See each fail first.
2. A migration (the next free id; 14 is next today, `packages/core/src/db/migrate.ts`): the projection's columns, filled from the bodies in the migration; the grant index; the counters (`item_counts`: items in all, per scope and status; `read_counts`: times each item was returned, the input `retentionUsage` counts today); the head row. Each is written in `appendEvent`'s transaction by `project` and rebuilt by `rebuild()`. None is a schema change: `packages/core/src/schema.ts` is not edited (ADR 0038's side-table pattern).
3. `read.ts`: the reachable set by index; the `out_of_reach` count as total minus reachable from the counters; the term match and the content hashing over the reachable rows only; the second projection read under the lock limited to the rows the snapshot named plus those changed since (the events after the snapshot's head). `write.ts` and `retention.ts`: the indexed reads.
4. The content digest for `retiredContent` is an HMAC under the log's digest key where the log keeps one (`packages/core/src/crypto/digest-key.ts`), never a plain hash of person content, and is rewritten by an offboarding's redaction in the report's transaction (`packages/core/src/plane/offboard.ts`); the residue check (`packages/core/src/residue.ts`) reads the new columns and counters.
5. `docs/tasks/backlog.md`: card X15's three rows closed, naming this card. Log entries, with the counts before and after.

Absorbs: nothing.

Files: packages/core/src/db/migrate.ts, packages/core/src/events.ts, packages/core/src/items.ts, packages/core/src/plane/read.ts, packages/core/src/plane/write.ts, packages/core/src/plane/retention.ts, packages/core/src/plane/offboard.ts, packages/core/src/residue.ts, packages/core/src/side-tables.ts, packages/core/test/unit/plane/indexed-projection.test.ts (new), packages/core/test/bench/count.test.ts, packages/core/test/db/backends.test.ts, packages/core/test/unit/residue.test.ts, docs/tasks/backlog.md, docs/log/.

MCP (plan rule 8): none; every tool answers as before, sooner.

Depends on: GV2 (the baseline it moves).

Decision: none, if every decision is byte for byte unchanged; a decision that moves stops the card.

Acceptance: `make test-one T=packages/core/test/unit/plane/indexed-projection.test.ts`, then `make test-one T=packages/core/test/bench/count.test.ts` and `make test-invariants`. The tests show the indexed path deciding byte for byte as the scan, and the counts bounded.

How it is shown offline, and what it needs: the tests and `make perf-budget MEASURE=1` (card GV2's cells at 10,000 and 100,000 items), no model, no network.

How it stays governed: the indexes and counters are projections of the log, written in the append's transaction and rebuilt from events alone (ADR 0072 decision 7); the read filter is unchanged and still decides every candidate.

Risks: an index that misses an item is a silent recall loss, and one that adds an item out of reach is a leak: the oracle test and the invariants run on every event kind. A plain digest of content in a column would let a reader of the database confirm a guess and would outlive redaction; the keyed digest and its rewrite at offboarding answer both. The read's second projection read exists for erasure and adoption under the lock (the comment in `filteredRead`); narrowing it must keep that guarantee, so the stateful model's crash windows run on it.

Guard: plan section 4, rule 7, the second case: decisions byte for byte unchanged, shown by the oracle test, `make test-invariants`, and `make test-repro` on the MANIFEST rows whose scripts call `Plane.read` or `Plane.write`. No policy option, no `schema_version` bump. Rerun before the pull request: each of the 14 configs in the Makefile's `RUNNER_FIXTURES` replayed (`make run CONFIG=research/configs/<name>.json`, a cassette miss an error, zero new calls) and `make bench BENCH=gatemem`. Pilot-run code it edits, for its `change` entry: `packages/core/src/plane/read.ts`, `write.ts`, `retention.ts`, `events.ts` and a migration.

Out of scope: the principal snapshot (GV4); the text index (GV5); batching (GV6).
