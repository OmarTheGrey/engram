# GV4 Principal snapshot: an asker's reach and clearance resolved once, invalidated by the events that change them

Status: done, merged into post-dogfood as #347 (2026-12-23), its MANIFEST rows' follow-up #348 (card GV51 corrected this line, 2026-12-23); built on branch gv4-round4, reviewed and the review's findings fixed on the branch; the epoch row is migration 15; due by gate C, 3 January 2027 (card PC12, docs/roadmap.md, "Phases and gates"). Paths: packages/core/src/plane/principal.ts (new), packages/core/src/plane/read.ts, packages/core/src/plane/guard.ts, packages/core/src/events.ts, packages/core/src/items.ts, packages/core/src/db/migrate.ts, packages/core/test/property/principal-snapshot.test.ts (new), docs/log/.

Amended on 2026-12-13 for the category axis (ADR 0073, amendment of 2026-12-13, decision 30): the snapshot holds the asker's clearance per purpose and category.

From `docs/tasks/govern-plan.md`, phase 1 (ADR 0072, decisions 5, 7 and 11; plan section 5, stage 1, "Resolve"). Lane: plane. Phase: 1. Effort: M. Read AGENTS.md, the plan and ADR 0072 before starting, then card GV3 and `packages/core/src/policy/evaluate.ts` (`reachable`, `readableScope`).

Goal: the guard's first stage reads a principal snapshot instead of recomputing it: for an actor (its id, level and memberships, which the surface supplies on the `Actor`, `packages/core/src/actor.ts`) under the plane's policy, the readable scopes, the items granted to it with each grant's class and expiry, and (from card GV10) its clearance per purpose and category. The snapshot is keyed by the actor, the policy's id and version, and the seq of the last event that can change reach; it is dropped when such an event appends, and rebuilt from the projection on the next call. A property shows cached equals uncached over random operations.

Why: the plan's section 5 gives the resolve stage 2 ms of the 50 (F4). Every read appends a read event (`packages/core/src/plane/read.ts`), so a snapshot keyed by the log's head would never hit; it is keyed instead by the last event that changes what an actor can reach, which a read never is (ADR 0072, decision 7).

Steps:

1. Tests first. `packages/core/test/property/principal-snapshot.test.ts`, on SQLite and embedded Postgres, with fast-check: over random sequences of writes, grant changes (add, remove, expiry passing), promotions, moves, retirements, offboardings, withholds and reads by actors of random memberships, every guard and read with the snapshot returns, explains and records byte for byte what it returns with the snapshot turned off; after any reach-changing event, the next call rebuilds. A test that two handles of one log never serve each other's stale snapshot (the cache is per handle and checks the key under the read's lock). See each fail first.
2. The reach epoch: a one-row side table, the seq of the last event whose op and decision can change reach (an allowed write, update, promote, retire, evict, grant change, offboarding step, withhold, pause, consent change, adoption), written in `appendEvent`'s transaction and rebuilt by `rebuild()`.
3. `packages/core/src/plane/principal.ts`: the snapshot, pure over the projection and the policy; a bounded map per plane handle (least recently used, a stated size); the key checked again under the read's lock, so a snapshot older than the epoch is never used (fail closed: rebuilt, never served).
4. `read.ts` and `guard.ts` read it; the read's reason and counts are unchanged. Log entries.

Absorbs: nothing.

Files: packages/core/src/plane/principal.ts (new), packages/core/src/plane/read.ts, packages/core/src/plane/guard.ts, packages/core/src/events.ts, packages/core/src/db/migrate.ts (the epoch row; one migration with the next free id), packages/core/src/plane.ts, packages/core/test/property/principal-snapshot.test.ts (new), docs/log/.

MCP (plan rule 8): none; `memory_guard` and `memory_read` answer as before.

Depends on: GV3.

Decision: none; ADR 0072 decision 7 sets the key's rule.

Acceptance: `make test-one T=packages/core/test/property/principal-snapshot.test.ts`; then `make test-invariants`. The property shows cached and uncached reads identical over random operations.

How it is shown offline, and what it needs: the property and card GV2's resolve-stage cells, no model, no network.

How it stays governed: the snapshot is derived from the log, keyed by what changes it, checked under the lock and rebuilt rather than trusted; the read filter still decides each candidate.

Risks: a reach-changing event left off the epoch's list is a stale grant honoured: the property generates every op the log knows, and a test holds the list to `MemoryEvent`'s op enum so a new op fails until classified. A grant's expiry passes with no event: the snapshot keeps each grant's expiry and the read filter judges it at the read's time, so expiry needs no invalidation.

Guard: plan section 4, rule 7, the second case: decisions byte for byte unchanged, shown by the property, `make test-invariants` and `make test-repro` on the MANIFEST rows whose scripts call `Plane.read`. No policy option, no `schema_version` bump. Rerun before the pull request: each of the 14 configs in the Makefile's `RUNNER_FIXTURES` replayed (`make run CONFIG=research/configs/<name>.json`, a cassette miss an error, zero new calls) and `make bench BENCH=gatemem`. Pilot-run code it edits, for its `change` entry: `packages/core/src/plane/read.ts`, `events.ts`, a migration.

Out of scope: a snapshot shared between processes; the projection snapshot at seal (GV19).
