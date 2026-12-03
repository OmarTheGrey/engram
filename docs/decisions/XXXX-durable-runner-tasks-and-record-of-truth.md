# ADR XXXX: The durable runner runs one Pi Durable task per session; results.jsonl stays the record a resume trusts

Status: proposed, 2026-12-03
Deciders: drafted by card RN2; for acceptance under the lead's delegation
Supersedes: nothing. It builds on ADR 0001 (decision 6: Pi Durable behind `ENGRAM_RUNNER=durable`, the default runner a plain queue over the SDK), ADR 0017 (every call cached, metered and seeded), and the runner's journal of cards RV1 (append as each session ends, `RESUME=1`, `run.json`'s fingerprint), RV6 (`run.lock`, shards) and X22 (the programme-wide spend cap); it amends none of them.

## Context

ADR 0001 adopts Pi Durable (`Harness`, `defineTask`) for a checkpointed, parallel experiment runner behind a flag. Since then the default runner gained most of what checkpoints were for: card RV1 appends each row as its session ends and resumes a killed run, card RV6 runs shards in parallel processes and merges them byte for byte, and card X22 checks the programme's spend cap before each session. Card RN2 is to give "the same runs as RN1" on Pi Durable, with the same results file after a forced restart. Several choices were open and another card could make them differently:

- what a durable task is: one per session, or one per run with a phase per session;
- where checkpoints live;
- which record a resume trusts when the journal and the checkpoints disagree;
- how many sessions run at once, and how output order stays the config's;
- how the spend ceiling and the cap, checked before each session, survive concurrency and a restart.

## Decision

1. **One task per session.** Each (item, condition, store, seed) is one task of kind `engram.runner.session`, version 1, whose single phase runs the session through `sessionRunner` in `packages/runner/src/run.ts` (the default runner's own code: probe, judge, outer retry) and commits the row as its outcome, as JSON. Every task is created with Pi Durable's `abandonOnRestart`: a task a killed process left unfinished is abort-marked by the next Harness's first scheduling pass and never runs its phase again, and its session is run as a new one (decision 5), as the default runner reruns a session it did not finish. A session-scoped document maps each session to its task and records the run's fingerprint.
2. **Checkpoints live in the run's folder.** `<out>/durable/harness.sqlite` (Pi Durable's SQLite storage, `node:sqlite`), never under `~/.engram`. The journal removes `durable/` whenever it starts a folder afresh or merges into it, so a checkpoint never outlives the results it was taken beside; checkpoints whose fingerprint is not the folder's are refused before any session runs.
3. **results.jsonl is the record of truth.** Rows are written to the journal in the config's order. A session results.jsonl holds is never asked of the checkpoints; a session it does not hold is taken from a completed task's outcome if one exists, and otherwise (its task unfinished, failed or aborted, or none) run as a new session. The durable runner writes no file the default runner does not, so `results.jsonl`, `events.jsonl` and `summary.json` are byte for byte the default runner's; `usage.jsonl` holds the same calls, in the order they returned, so calls made at once may interleave (and, as under the default runner, a session rerun after a crash records its replayed calls as hits). The default runner resuming a durable folder drops its checkpoints, since it writes every unwritten session itself.
4. **A bounded window in config order.** At most `ENGRAM_RUNNER_WIDTH` sessions (default 4, at most 16) are running or finished and not yet written; the head of the window is written first, whatever order the tasks finish in. Pi Durable 1.3.0's scheduler has no concurrency setting, so the bound is the window's.
5. **No session starts past the window or its check.** A session starts only as a new task, created after the window has room and the journal's checks pass, as in the default runner (the run's `spend_ceiling_usd`, card RV1; the programme's cap, card X22). A reopen starts nothing by itself: unfinished tasks are abandoned (decision 1), and a store holding an unfinished task that could resume is refused before the scheduler starts. A live run under a ceiling or a cap runs one session at a time: the cap's estimate is the ledger's growth between two checks, which only a serial run keeps true. So the durable runner starts exactly the sessions the default runner would start from the same folder, and passes a limit by no more than it does. (Amended by card RN2's review fix pass, 2026-12-03: the first draft checked each unfinished task once, back to back, and then let them all resume at once past the width and the checks, review finding RN2-1.)
6. **Scope.** GateMem configs only; the run command refuses MEM-INV-Bench, LongMemEval, lint and the Distill pipelines under the flag, and `MERGE=`, with exit 2, and a suite with such a member before any member runs. Pi Durable is imported only under `packages/runner/src/durable/`, reached by a dynamic import from `runConfig` under the flag; a test holds both.

## Consequences

- No thesis result depends on the durable runner (ADR 0001, Risk); a registered run and its files are the same under either runner, so choosing it changes nothing a reader of the results can see.
- The checkpoints hold each row a second time, about the size of results.jsonl and events.jsonl; at H1's full size sharding (RV6) stays the way to run in parallel.
- Capped live runs gain checkpoints but not parallelism until each session's cost is metered apart (backlog, "Parallel live runs under a spend limit").
- Pi Durable 1.3.0 is pinned with the other pi packages; `@earendil-works/chord` 1.3.0 is a direct runner dependency for its `Context`. A pi bump moves them together.
