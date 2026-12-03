# RN2 Durable runner behind a flag

Status: done on branch a4-rn2, awaiting review. Paths: `packages/runner/src/durable/run.ts`, `packages/runner/src/run.ts` (the flag, `runnerMode`, `durableWidth`, the shared `planSessions`, `sessionRunner` and `finishConfig`), `packages/runner/src/journal.ts` (`DURABLE_DIR`), `packages/runner/scripts/run.ts`, `packages/runner/test/durable.test.ts`, `packages/runner/test/durable-imports.ts`, `packages/runner/package.json`, `pnpm-lock.yaml`, `docs/deps.md`, `docs/decisions/XXXX-durable-runner-tasks-and-record-of-truth.md`. Blocked on 2026-12-03 until the orchestrator pinned pi-durable 1.3.0 under the lead's delegation (`docs/log/2026-12-03-rn2-decision-pin-pi-durable.md`). Restated from the code on main at `de4349ff` (`docs/log/2026-12-03-rn2-decision-card-restated.md`).

Added by ADR 0001; experimental upstream. Listed as gap F14 in `docs/decisions/consistency.md` (ADR 0001 decisions 6 and 7 describe the flag; only a comment in `packages/runner/src/run.ts` exists).

Goal: the same runs as RN1 on Pi Durable (`Harness`, `defineTask`) for checkpointed, parallel runs, only when `ENGRAM_RUNNER=durable`.

Why: ADR 0001 adopts Pi Durable for the parallel, checkpointed experiment runner behind the flag, with the default runner a plain queue over the SDK so no card blocks on an experimental API. The default runner already resumes (card RV1: `results.jsonl` and `usage.jsonl` appended as each session ends, `RESUME=1`, `run.lock`) and runs in parallel by process (card RV6: `SHARD=i/n`, `MERGE=n`); this card adds the same inside one process, through the harness the plane is built on, and must not change a byte of any result.

What already exists (checked on main at `de4349ff`): `runConfig` in `packages/runner/src/run.ts` (the session loop, `sink.proceed()` before each session); `packages/runner/src/journal.ts` (the run folder's `run.json` fingerprint, refusal of a folder another config wrote, `run.lock`, the per-run `spend_ceiling_usd` checked by `overCeiling`, `Stopped.reason`); `packages/runner/src/spend-cap.ts` (card X22: the programme-wide cap in billed dollars over the shared spend root, `<home>/.engram/spend` or `ENGRAM_SPEND_ROOT`; exit 4 at the cap, 3 at the ceiling); `packages/runner/src/shard.ts` (RV6). The pinned version `@earendil-works/pi-durable@1.3.0` (npm, MIT, published 2026-10-15, the pi pin) exports `Harness`, `defineTask` (a named, versioned state machine with a checkpoint per phase), `MemoryStorage`, and SQLite and JSONL storage under `./storage/sqlite/node` and `./storage/jsonl/node` (read from its packed README and `dist/*.d.ts`, not installed).

Steps:

1. The pin, once the orchestrator agrees: `@earendil-works/pi-durable` 1.3.0 in `packages/runner/package.json` only, its row in `docs/deps.md` (rule 11). It brings two packages new to the lock: `@earendil-works/chord` 1.3.0 (MIT) and `@silvia-odwyer/photon` 0.3.3 (Apache-2.0, WASM, published 2025-05-10); its other dependencies (pi-ai, pi-codemode 1.3.0, typebox 1.3.27, diff 8.0.4) are in the lock already.
2. Tests first (`packages/runner/test/durable.test.ts`): the smallest registered fixture config the runner replays offline from cassettes (RN1's `research/configs/rn1-gatemem-probe.json`) run under `ENGRAM_RUNNER=durable`, stopped after k sessions (a thrown stop or a killed child process), then resumed; `results.jsonl`, `events.jsonl` and the summary equal the default runner's byte for byte, with zero new model calls (rule 7); a resume refuses a folder another config wrote, as RV1's; the spend ceiling and the X22 cap are checked before every session the durable path starts, with the same `Stopped` reasons and exit codes; and a test that the default path never loads pi-durable (an import of `@earendil-works/pi-durable` only under `packages/runner/src/durable/`, reached by a dynamic import behind the flag).
3. `packages/runner/src/durable/`: each (item, condition, store, seed) session one durable task keyed by its session key; checkpoints in the run's output folder under `.engram/` (never `~/.engram`); parallelism bounded by a config or environment value; rows written in the config's session order whatever the completion order, so the files match the default runner's.
4. AGENTS.md and CLAUDE.md: the `make run` line names `ENGRAM_RUNNER=durable`.
5. A `change` entry; a `decision` per choice in Decision; a `failure` per failure met.

Files: packages/runner/src/durable/ (new), packages/runner/src/run.ts (the flag's branch only), packages/runner/scripts/run.ts (the flag), packages/runner/test/durable.test.ts (new), packages/runner/package.json, pnpm-lock.yaml, docs/deps.md, packages/runner/README.md, AGENTS.md, CLAUDE.md, docs/log/

Depends on: RN1 (merged, #7), RV1, RV6 and X22 (merged). Blocked on the pin of step 1.

Decision: the task shape (one task per session, or one task per run with a phase per session); the storage (SQLite in the run folder, or JSONL); how the cap and RESUME carry over (the journal's checks reused, never bypassed by the durable scheduler); the bound on parallelism and how output order is made deterministic; whether a durable checkpoint replaces or sits beside RV1's `results.jsonl` as the record a resume trusts. An ADR XXXX if the task shape or the record of truth is a choice another card could make differently.

Acceptance: `ENGRAM_OFFLINE=1 make test-one T=packages/runner/test/durable.test.ts`: the RN1 config under `ENGRAM_RUNNER=durable`, restarted after k sessions, produces the same `results.jsonl` sha256 and summary as the default runner, with zero new model calls; and the whole `@engram/runner` project passes unchanged.

Must not move: any registered config, cache key, committed cassette, fixture or MANIFEST row; the default runner's behaviour with the flag unset.

Out of scope: any dependency on Pi Durable outside `packages/runner` (AGENTS.md); a thesis result depending on it (ADR 0001, Risk); the inspector's live session view (ADR 0001 decision 7, the other half of gap F14).
