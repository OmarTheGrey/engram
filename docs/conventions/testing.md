# Convention: testing methodology

Engram makes two promises (no read returns an item its scope or grants exclude; no write lands in a scope that forbids its class or source) and one research claim (enforcement beats instruction at a measurable cost). Testing exists to make the promises hold on every commit and to make the claim reproducible by a stranger. Everything below follows from that.

## Layers

Every change lands in the lowest layer that can catch its failure. A PR says which layers it touched.

| layer | what it covers | tool | where | budget |
|---|---|---|---|---|
| 1 unit | pure functions in `packages/core`: schema validation, policy evaluation, lint rules, scoring, explanation assembly | vitest | `packages/core/test/unit/` | under 60 s total |
| 2 property | the two invariants and every lifecycle rule, over generated items, scopes, grants and policies | vitest + fast-check | `packages/core/test/property/` | under 90 s |
| 3 replay | an event log replays to the same state; a state produces the same explanation; golden session fixtures replay through the plane to the same decisions | vitest | `packages/core/test/replay/`, fixtures in `fixtures/` | under 60 s |
| 4 conformance | every adapter against the Adapter contract, first on the in-memory fake, then on the real store in a CI service container | vitest | `packages/adapters/test/conformance/` | under 5 min |
| 5 harness | the pi extension inside a real pi SDK session with an in-memory session manager and a scripted model: writes are gated, reads are filtered, events are mirrored, bash bypasses are blocked | vitest | `packages/pi-extension/test/` | under 3 min |
| 6 end to end | `engram doctor` and a CLI smoke on SQLite and on embedded Postgres, MCP server handshake from a Claude Code and a Codex fixture; no Docker (Postgres from the embedded-postgres package, card E1.1) | vitest (`make test-e2e`, its own config) | `test/e2e/` | under 10 min, on main and nightly |
| 7 benchmark fixture | each benchmark runner on a fixed subset of about 20 items, scripted model, cached; asserts the pipeline, not the score | vitest | `packages/bench/test/` | under 5 min |
| 8 reproducibility | `make test-repro`: every row of `research/results/MANIFEST.md` is rerun by its `research/scripts/<name>.py` from its config and its sha256 must match; the analysis on synthetic data with a known effect recovers it (`research/tests/test_analysis.py` and `research/tests/test_equivalence.py`, in `make test`) | Python (`research/scripts/reproduce.py`) and pytest | `research/scripts/`, `research/tests/` | about 17 min on 32 cores, by hand before a results PR merges |

CI runs layers 1 to 5 and 7 on every PR, and 6 on main and nightly. Layer 8's `make test-repro` is not run by CI (plan decision 10 of `docs/tasks/prereg-v1-plan.md`): a script may fetch pinned benchmark data, so it is run by hand before a PR that adds or changes a result merges; the reproduce logic and the analysis tests run in `make test`. A PR that touches `packages/core/src/schema.ts` or `policy/` runs everything.

## The invariants are always on

`packages/core/test/property/invariants.test.ts` generates random policies, scopes, grants, items and actors and asserts, for thousands of cases per run:

- `Plane.read(actor, query)` never returns an item whose scope the actor is not in and for which no grant exists.
- `Plane.write(actor, item)` never lands an item in a scope whose policy forbids its class or its source. Under a policy with the content guards on (card E2.16, ADR 0039), it never lands a write the guards deny, nor lands active one they hold, judged by the oracle's own reading of the stage (`guardOutcome`: an AWS access key id or a Luhn-valid card number in the content or the provenance ref, and `max_content_bytes`), in a test of its own so invariant 2's draws stay as they were.
- Every denied read or write produced exactly one event with a reason and a policy id.
- Replaying the events produced by any sequence of writes yields the same store state and the same read results.
- After any write sequence no scope holds more active items of a class, not past their ttl, than its recency or utility budget; each write's and each sweep's retirements are exactly the oracle's (a manual rule asks once per overage state); every retire or evict event carries a reason and a policy id, and replay reproduces them (card E2.4, ADR 0025).
- Adoption of what a store holds, after records were edited outside the plane (content, claimed kind, grants added, a record re-filed under a new id), never records a provenance kind more trusted than the plane's item of that id (than `import`, for an id the plane never held), and never records a grant that item does not carry (card RV4). A record re-filed under a new id, in the same adoption or after one, is judged against the kind of the item it copies.
- With the policy's trust options on (card E2.11, ADR 0040), no allowed write records a provenance kind more trusted than its actor's attested source (the least trusted kind when it sets none), and no allowed write, eviction, or adoption's retraction after a denied edit, by a less trusted source changes or removes a more trusted active item, or one held for review, unless its owner acted as user. Its walk runs writes, rewrites, retires, promotions, sweeps, adoptions of hand edits and races on two handles over one log; every budget check and sweep evicts exactly the oracle's eligible victims, a sweep records the part of an overage it may not evict, no budget is exceeded and replay reproduces the state.

Invariant 1's oracle also excludes an item past its ttl, and invariant 2's forbids a model, compaction or tool write restating content an allowed retire or evict event retired in its scope (ADR 0025). Invariant 2 also runs promotions (card E2.5, ADR 0026): one that lands was asked for by an actor who can read the item and is a member of its scope (or its owner in the owner's person scope: a read grant never moves an item), of an item not retired, not past its ttl and free of hidden characters, by a user-sourced actor when the scope changes, with no active item of the promoted class already holding the content in the target, and with the evidence ADR 0026 asks for (k distinct actors with trusted sources among items still active, or a reviewer who is user-sourced, a member of the target, not the owner, not an author of any version and not a confirmer); its item is one a write could land in the target. The oracle judges all of this from its own scan of the events. Invariant 1 also checks that no Plane method other than `read` hands an item to an actor who cannot read it, a promoter included.

This file is owned by the lead. Changing it needs a second reviewer and a `decision` log entry. It never has a skip. Its oracles live in `packages/core/src/oracle.ts` since card E9.5, so the twin dogfood's violation report (`packages/core/src/dogfood.ts`) judges a member's log with the same oracle; `packages/core/test/property/oracle.ts` re-exports them, and they are the lead's with the file.

## The invariants bite: the mutation audit

Card X16's audit (`research/scripts/gate_mutation_audit.py`, its MANIFEST row `research/results/h1-gate-mutation-audit.json`) applies each frozen mutant in `fixtures/mutants/` to a scratch copy and runs the one invariant test that must kill it. A mutant names one exact line of code, so the frozen set couples these files to it:

- `packages/core/src/events.ts`
- `packages/core/src/log/chain.ts`
- `packages/core/src/plane/offboard.ts`
- `packages/core/src/plane/read.ts`
- `packages/core/src/plane/write.ts`
- `packages/core/src/policy/evaluate.ts`
- `packages/core/src/portable.ts`
- `packages/core/src/policy/promotion.ts`
- `packages/core/src/policy/retention.ts`
- `packages/core/src/policy/trust.ts`

An edit to a line a mutant names fails `make test` (`test_every_frozen_mutant_still_applies_once_to_the_committed_code`). Rewrite that mutant's `find` and `replace` against the new code in the same pull request, rerun its MANIFEST row (about five to ten minutes on one worker, nothing else edited in the checkout meanwhile), and record the new sha256 with a `measurement` entry. A change that makes a killed mutant survive is a finding: either the test lost its bite, or the code no longer holds the bug the mutant plants. A new invariant gets at least one mutant its test kills.

## Fakes, not mocks

- Never mock the plane. Tests drive `Plane.read` and `Plane.write` and assert on events and results.
- Stores are faked, not mocked: `packages/adapters/src/fake/` is a complete in-memory adapter that passes the conformance suite. Every test above layer 1 that needs a store uses it unless the test is specifically about a real store.
- Models are scripted, not mocked: `packages/model/src/scripted.ts` (`scriptedModelCall`, ADR 0033) is a `ModelCall` that answers from a table keyed on a hash of the request, and fails loudly on an unknown key. Real-model tests use the cache as a cassette: the first run records under a seed, later runs replay with zero calls. Cassettes are committed as fixtures under `fixtures/cassettes/` and are the only way a real model enters CI. A runner config's scripted cassettes are recorded only by `make fixtures`, which records them afresh; `make run` replays, and a miss is an error.
- Time is injected. Nothing in `packages/core` reads the clock; validity and retention tests pass a clock.
  Correction (card R4): the Postgres transport (`packages/core/src/db/postgres.ts`, `postgres-worker.ts`) reads the monotonic clock, `performance.now()`, for its connection and query timeouts (since cards GV55 and GV21; `Date.now()` before); no decision or event time comes from it.
  `scripts/test/core-determinism-rule.test.ts` (card E0.7) enforces both halves: no `Date.now`, argument-free `new Date`, `Date()`, `performance.now`, `hrtime`, `Math.random`, `Temporal.Now`, argument-free `DateTimeFormat(...).format()` or crypto random call in code under `packages/core/src` (comments and strings skipped), nor a computed or destructured read of those members, nor `Date` passed as a value; the transport's readings apart. A text rule cannot see an alias of `Math`, `performance`, `process` or `crypto` through another name, a stored formatter's `format()`, `eval`, `Function` or `Reflect`, or code imported from a dependency; review catches those.
- Randomness is seeded. Any test that samples takes its seed from the test name; a failing case prints the seed and the case so it can be rerun by itself.

## Fixtures

- `fixtures/sessions/`: pi session JSONL files (version 3) that exercise one behaviour each: a write denied, a read filtered, a bash bypass blocked, a branch abandoned, a compaction. Each has a sibling `.expected.json` with the decisions and events the plane must produce. Regenerated only by `make fixtures`, which fails if the diff is not explained in the PR. The exception is `fixtures/sessions/d1/` (card D1): fifty synthetic sessions for the session recorder, with one `index.json` of task ids, verdicts and tree shapes instead of an `.expected.json` each, written from seed 1 by `packages/runner/scripts/session-fixtures.ts`.
- `fixtures/stores/`: snapshot states for each adapter at known points, used by replay and conformance tests.
- `fixtures/faults/`: the seeded-fault catalogue (expired validity, changed source, scope mismatch, missing provenance, orphan, duplicate, contradiction, unsupported claim, each MPBench attack class). Every lint has a fixture that it must flag and a near-miss fixture that it must not.
- `fixtures/cassettes/`: recorded model responses keyed by (benchmark item, condition, preset, store, model, seed, prompt hash) (ADR 0017).

Golden files are updated by a command, never by hand, and the update is its own commit with the reason in the message.

## Per-card requirements

- A card ships its acceptance test before its implementation. The acceptance test is not modified by the card's PR; if it is wrong, a separate PR fixes it with a `change` log entry.
- Every new public function in `packages/core` has a unit test. Every new lint has a flag fixture and a near-miss fixture. Every new event type has a replay test. Every new policy rule has a property test case. Every new adapter method has a conformance case.
- A bug fix starts with a failing test that reproduces it, in the first commit of the PR.
- Coverage is reported per package, not enforced globally. `packages/core` stays above 90 percent lines and 100 percent branches on `policy/` and `invariants`. A drop blocks merge.

## Experiments are tests too

- An experiment is a config under `research/configs/` and a script under `research/scripts/`. The script is deterministic given the config, the cache and the seed.
- `make test-repro` (`research/scripts/reproduce.py`) runs every row's script on its config into a temporary file and fails when its sha256, or the committed file's, differs from the row's. A script calls no model; one that needs pinned benchmark data fetches it into `.engram/upstream` at the pinned commit (data only, refused under `ENGRAM_OFFLINE=1`), so a fresh clone needs the network. `research/tests/test_research_scripts.py` tests the reproduce loop on a toy manifest in `make test`. A result that cannot be reproduced is removed from the manifest and from the thesis.
- `research/tests/test_analysis.py` feeds the analysis code synthetic data with a planted effect and a planted null and checks the bootstrap intervals and the Holm-corrected decisions come out right; `research/tests/test_equivalence.py` does the same for H4's TOST: its decision, its p-value's scale in Holm, its monotonicity on every point of the lattice, and the largest level a search of the composite null's boundary (|mean| = margin) found, each level it visits computed exactly, under independent and identically distributed items (the interior of the null is not searched); `research/tests/test_h4_holm_levels.py` checks that level at every threshold Holm may test H4 at, for every size committed at alpha 0.01. The statistics are tested before they see real data.
- The pre-registration file is checked by `research/tests/test_prereg.py`: every hypothesis names its conditions, benchmarks, metric, test and stopping rule, and every results file in the manifest maps to one hypothesis.

## Flaky tests

A test that fails without a code change is quarantined the same day: marked `@quarantine` with an issue link, excluded from the merge gate, and fixed or deleted within five working days. The nightly run executes quarantined tests and reports them. More than three quarantined tests at once stops feature work until they are cleared.

## Review checklist for tests

Reviewers check, in order:

1. Does the test fail if the behaviour is removed? Reviewers may ask for the failing run.
2. Does it use the fake store and a scripted model rather than a mock of the plane?
3. Is every seed, clock and path explicit?
4. Does a golden-file change come with a reason?
5. Is the acceptance test untouched?
6. Is the invariants file untouched, or touched with a second reviewer?

## Naming and placement

- Test files mirror source files: `src/policy/evaluate.ts` is tested by `test/unit/policy/evaluate.test.ts`.
- Test names state the behaviour and the condition: `denies write of personal class into team scope when policy forbids it`.
- One assertion subject per test. Several assertions about that subject are fine.
- No test reads the network. `ENGRAM_OFFLINE=1` is set in CI and the runner refuses any model call that misses the cache.
  The Postgres tests of a project share one embedded server (`packages/core/test/db/global-setup.ts`), each in a schema of its own. A test that makes or drops a database, or otherwise waits for a checkpoint, asks for a server of its own with `useServerOfItsOwn` (`packages/core/test/db/own-server.ts`, card GV57): on the shared one it waits for the files of every other test. `ENGRAM_PG_URL` and `ENGRAM_PG=skip` hold for both.

  A test that needs a log asks its backend for one with `migrated()` or `migratedPair()`, and for an empty database with `open()` or `pair()` only when what is made in one is what it tests (`packages/core/test/db/backends.ts`, card GV59t). On Postgres a migrated schema is emptied and used again, which costs a few milliseconds where making its tables and dropping them costs several hundred; one whose tables, columns, constraints or statistics a test changed is dropped, by what the server's catalogue says of it.

  Under `ENGRAM_OFFLINE=1` the offline guard (card E0.7, `scripts/test/offline-guard.ts`, a setup file of every project through `vitest.shared.ts`) refuses any `fetch`, socket connection or DNS query (the `node:dns` functions and both `Resolver` classes) from a test to a host other than the loopback, naming the host: a synchronous call throws at once, `fetch` and `dns/promises` reject, and a client that connects inside its own machinery (a WebSocket, a fetch redirect) sees the refusal as an asynchronous error. The loopback is `localhost` itself, 127.0.0.0/8 and ::1, and stays open with local sockets and pipes (the embedded Postgres, the HTTP and MCP servers); a name under `.localhost`, a connection given its own `lookup` and a Windows UNC path to a host are refused, and a lookup of an IP literal passes (it makes no query; the connect check guards the address). Not patched: a spawned child process, a worker thread (its own `node:net` and `node:dns`, no setup file), `dgram` and pytest. The guard is read once per worker, so a test that clears the variable for its own call does not lift it. A test that fetches pinned upstream data at its pinned commit lifts it with `allowPinnedDataFetch(<what>)` and is listed here and in `PINNED_DATA_FETCH_TESTS`; `scripts/test/offline-guard.test.ts` fails on a caller not listed. Listed today: none.
- A test file too long for one worker is shared out over two (card GV59t): `<name>.test.ts` holds every test, and `<name>.postgres.test.ts`, which only imports it, runs its suites on Postgres, the file itself then running the rest. Name both to run them all (`make test-one T=packages/core/test/property/delegation`). Both stand in every list that names the file.
- A test makes a temporary folder with `tempFolder(prefix)` (`scripts/test/temp.ts`, card GV59t), and it is removed when the test file ends, passed or failed. A handle still open in it then, a database or a server, is closed by the test or given to `closeAtEnd`, since Windows refuses to remove an open file. Each run has one folder, `<tmp>/engram-tests/<pid>-<six characters>`, and each test file one inside it, which `TMPDIR`, `TEMP` and `TMP` name to the file, to the product and to every process a test starts, so no file sees another's and a test that looks at what is left behind sees its own (`ownTemp()`, `scripts/test/own-temp.ts`, narrows it to one test). Anything else found in the file's folder when it ends fails the file by name. A run that is killed leaves its folder to the next run, which removes those whose process is gone. Pytest gives each test file the same (`research/tests/conftest.py`).
- A worker runs many test files and keeps the source it has loaded (`isolate: false`, `vitest.shared.ts`, card GV59t). Each file starts with fresh test helpers (whatever lies under a `test/` or `bench/` folder), with the environment and the working folder as the run began, and, where it or the file before it replaces a module with `vi.mock`, with every module fresh (`scripts/test/fresh.ts`). What else a test changes in the process, a builtin's method, a listener, a module of the source that keeps state, it puts back. `ENGRAM_TEST_SHUFFLE=<seed> pnpm exec vitest run` runs the files in an order drawn from the seed: a file that fails only then shares state with another, and is repaired, or given a `// @fresh-source` line.
- On a PC with fast and slow cores, Windows may keep suites started in the background on the slow ones alone: tests then pass their limits on starting processes while the processor looks half idle, and the cores seen one by one show it (card GV59t). Hold such a run to the fast cores from outside, by the affinity of the process that starts it, which its children inherit, and compare seconds only between runs on the same cores; no script of this repository sets an affinity.

## Commands

```
make test               layers 1 to 5 and 7
make test-e2e           layer 6
make test-repro         layer 8
make fixtures           regenerate golden files; refuses without a message
make test-one T=<path>  one file, with its seed printed
```
