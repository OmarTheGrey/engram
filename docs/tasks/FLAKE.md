# FLAKE The replay property "rebuild equals incremental" passes on embedded Postgres under the full suite's load

Status: done, merged in #218 (`1fffd3d6`, 2026-12-03); built on branch a4-flake. Paths: `packages/core/test/db/backends.ts` (`logEmptier`), `packages/core/test/db/backends.test.ts`, `packages/core/test/replay/rebuild.test.ts`, `packages/core/test/replay/items-at.test.ts` (its two properties, the same cause; `docs/log/2026-12-03-flake-decision-items-at-too.md`).

From the roadmap's open findings (`docs/roadmap.md`, "Open findings, each left to a later card") and the failure entries that name the test: `docs/log/2026-11-26-e8-15-failure-rebuild-timeout-on-postgres.md`, `docs/log/2026-11-28-e2-15-failure-api-drops-and-load.md`, `docs/log/2026-11-28-e9-11-failure-rebuild-timeout.md`, `docs/log/2026-12-01-e8-8-failure-snapshot-update-ran-all.md`, `docs/log/2026-12-02-e9-9b-failure-rebuild-timeout.md`, `docs/log/2026-12-02-okp-change-fix-pass-gates.md`, `docs/log/2026-12-02-okp-change-after-main-gates.md`. The round of 2026-12-03 (closing round, card ten of ten). Lane: plane. Effort: S. No backlog row existed before this card; its last commit adds one, marked done.

Goal: Core's property test "rebuild equals incremental for any event sequence" (`packages/core/test/replay/rebuild.test.ts`) passes reliably on embedded Postgres while the whole core project runs under load, without weakening what it checks.

Why: The test hit the shared 30 s timeout (`vitest.shared.ts`) on its Postgres backend in at least seven recorded full-project runs since 2026-11-26 and passed every time it was rerun alone. Every card's gate run then needs a rerun and a failure entry, and a real failure of the property could be dismissed as the known flake.

Steps:

1. Diagnose before fixing: time the test alone and under the whole core project's load, on SQLite and Postgres, and find where the time goes (each run's database, its migrations, its teardown, the event sequence, connection waits). Record the timings in a `finding` entry (a `measurement` entry is for a result under `research/results/`).
2. Fix the cause the measurement names, in test code: the property's work per run must be bounded and cheap enough that four times the alone time stays well under the timeout. A raised timeout alone is not a fix unless the measurement shows the work is bounded and only queueing is slow.
3. Keep the property at least as strong: the same arbitraries (`arbId`, `arbEventInput`, sequences of up to 30 events over up to 4 ids), the same seed (`seedFor(NAME)`), at least the same run count per backend (500 on SQLite, `backend.runs(500)` = 100 on Postgres), and the same comparison (the incremental projection equals the rebuilt one). State the seeds and run counts before and after in a `decision` entry.
4. A test for any shared harness helper the fix adds, on both backends.
5. Prove it: the whole core project three times in a row with no timeout while another heavy process runs (the adapters project at the same time), with the counts; and the other Postgres-backed tests of core not slower than before.

Files: packages/core/test/replay/rebuild.test.ts, packages/core/test/replay/items-at.test.ts (its two properties, added once the baseline showed the same timeout), packages/core/test/db/backends.ts (a shared helper, if the fix needs one), packages/core/test/db/backends.test.ts, docs/tasks/FLAKE.md, docs/tasks/backlog.md (a row, marked done), docs/roadmap.md (the open finding, removed from the list), docs/log/

Depends on: nothing; main at de4349ff (#217).

Decision: where the time goes and which cause the fix removes; whether a reused database between runs is as strong as a fresh one, and how that is checked.

Acceptance: `ENGRAM_OFFLINE=1 pnpm exec vitest run --project @engram/core` three times in a row, each with no failure, while `pnpm exec vitest run --project @engram/adapters` runs at the same time; `make test-one T=packages/core/test/replay/rebuild.test.ts`; `make test-invariants`.

Must not move: any file under `packages/core/src/`, any MANIFEST row, fixture or cassette, the shared timeouts in `vitest.shared.ts`.

Out of scope: the embedded Postgres teardown's `EBUSY` on Windows (backlog row "Embedded Postgres teardown on Windows"); other slow tests; the server settings of the embedded Postgres.
