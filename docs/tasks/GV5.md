# GV5 Text index in the plane: candidates matched without a store's full scan, every match explained

Status: not started. Paths: packages/core/src/plane/text-index.ts (new), packages/core/src/plane/read.ts, packages/core/src/plane/retrieve.ts, packages/core/src/plane.ts, packages/core/src/db/migrate.ts, packages/core/src/plane/offboard.ts, packages/core/src/residue.ts, packages/core/src/side-tables.ts, packages/core/test/unit/plane/text-index.test.ts (new), packages/server/src/workspace.ts, packages/cli/src/doctor.ts, docs/log/.

From `docs/tasks/govern-plan.md`, phase 1, card 5 of 30 (ADR 0072, decisions 7, 8 and 11; plan section 5, stage 2, "matched by a text index the plane keeps"). Lane: plane. Phase: 1. Effort: L. Read AGENTS.md, the plan and ADR 0072 before starting, then ADR 0009 (and its amendment for the core pipeline), ADR 0013, ADR 0018, ADR 0051 and card GV3.

Goal: an option of the plane, `retrieval: { pipeline: "index" }` beside today's `{ pipeline: "core" }` (`PlaneDeps.retrieval`, `packages/core/src/plane.ts`), under which the candidates a query matches are found by a text index the plane keeps over its projection (SQLite FTS5; a Postgres `tsvector` column with a GIN index), restricted to the asker's reach by card GV3's columns, so the fetch no longer depends on a store's full scan (the files adapter's search reads every file: about one second at 1,000 items, `docs/architecture.md`). The relevance component stays explained: the matched terms and each term's contribution. Adapters are unchanged. Absent, every read is today's.

Why: the plan's section 5 gives the fetch stage 15 ms of the 50 (F4); a store that scans cannot meet it at 100,000 items. Ranking that cannot be explained is forbidden (AGENTS.md, "What not to do"), so the index's score is decomposed per term, never an opaque number.

Steps:

1. Tests first, `packages/core/test/unit/plane/text-index.test.ts`, on SQLite and embedded Postgres: `node:sqlite` on Node 24 has FTS5 (or the test fails and the card stops to choose, see Risks); with the option, the candidates are exactly the reachable items holding a query term (the oracle is the plane's own term match, `matchesQuery` in `packages/core/src/plane/retrieve.ts`), each with its matched terms in the explanation; without it, reads are byte for byte today's; an index rebuilt from events equals the incremental one; an offboarding leaves no row and no token of the erased content in the index or its shadow tables (the residue check reads them); under `erasure.mode: shred` a person scope's content is never indexed in plaintext (see Decision). See each fail first.
2. The migration (the next free id): the FTS5 virtual table, or the Postgres column and GIN index, filled from the projection; maintained by `project` in `appendEvent`'s transaction; rebuilt by `rebuild()`.
3. `packages/core/src/plane/text-index.ts`: the query (terms as today's `queryTerms`, no stemming the oracle does not share), restricted by scope and status in the same statement; the explanation's relevance as each matched term's share (ADR 0009's components). `read.ts` uses it under the option; the candidates then pass the read filter as now.
4. Erasure: the offboarding deletes the erased items' index rows in the report's transaction and, on SQLite, merges the FTS5 segments so no token survives in a free page (`secure_delete` already set on a sealing handle); the table is named in the register of side tables (`packages/core/src/side-tables.ts`) and read by `packages/core/src/residue.ts`.
5. The opener (`packages/server/src/workspace.ts`) sets the option only when the workspace asks (`--retrieval index`); `engram doctor` reports whether the index exists and agrees with the projection's count. Log entries.

Absorbs: nothing. FTS5 and GIN are features of the two databases already in use.

Files: packages/core/src/plane/text-index.ts (new), packages/core/src/plane/read.ts, packages/core/src/plane/retrieve.ts, packages/core/src/plane.ts, packages/core/src/db/migrate.ts, packages/core/src/events.ts, packages/core/src/plane/offboard.ts, packages/core/src/residue.ts, packages/core/src/side-tables.ts, packages/core/test/unit/plane/text-index.test.ts (new), packages/core/test/unit/residue.test.ts, packages/server/src/workspace.ts, packages/cli/src/registry.ts, packages/cli/src/doctor.ts, packages/cli/src/tools/local.ts (`engram_doctor`'s report), AGENTS.md and CLAUDE.md (the flag and doctor's line), docs/log/.

MCP (plan rule 8): `engram_doctor` reports the index; every content tool reads through it when the workspace sets the option.

Depends on: GV3.

Decision: a `decision` entry: under `erasure.mode: shred` the index holds no plaintext of a person scope (those scopes are matched by the plane's term match over the opened projection, as a store without search is today), since a plaintext index would outlive the shredded key; the stated cost is that person-scope matching under shred stays linear in the asker's own person scope.

Acceptance: `make test-one T=packages/core/test/unit/plane/text-index.test.ts`; then `make test-one T=packages/adapters/test/conformance/conformance.test.ts` unchanged, and `make test-invariants`.

How it is shown offline, and what it needs: the tests and card GV2's fetch cells with the option, no model, no network.

How it stays governed: the index only proposes candidates inside the asker's reach; the read filter decides each; the explanation names every matched term.

Risks: `node:sqlite` may be built without FTS5 on some platform; the card's first test checks it, and the fallback is a trigram table of the plane's own, decided in the card's entry. FTS5 keeps deleted tokens in segments until a merge, which the erasure step forces. Tokenisation differences between the index and the oracle would change candidates: the test compares both on a seeded corpus with punctuation, case and non-ASCII text.

Guard: plan section 4, rule 7, the first case: an option absent by default and in every registered run (no runner config, bench config or preset sets `retrieval.pipeline: index`), so every registered read is byte for byte today's, shown by the replays below and `make test-repro` on the MANIFEST rows whose scripts call `Plane.read`. No policy option, no `schema_version` bump. Rerun before the pull request: each of the 14 configs in the Makefile's `RUNNER_FIXTURES` replayed (`make run CONFIG=research/configs/<name>.json`, a cassette miss an error, zero new calls) and `make bench BENCH=gatemem`. Pilot-run code it edits, for its `change` entry: `packages/core/src/plane/read.ts`, `retrieve.ts`, `events.ts`, a migration.

Out of scope: dense retrieval of any kind; changing a store adapter's search; a stemmer or synonyms.
