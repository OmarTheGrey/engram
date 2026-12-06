# TW5 The delegation invariant

Status: done, merged in #266 (`f9fef86b`, 2026-12-06); built on branch `tw5-delegation-invariant`, reviewed, and its review fix pass done on the branch. Paths: packages/core/test/property/delegation.test.ts (new), Makefile (the `test-invariants` target), AGENTS.md and CLAUDE.md (that command's line), docs/log/2026-12-*-tw5-*.md.

From `docs/tasks/twin-plan.md`, pull request 6 of 60 (ADR 0063, decisions 4 and 5: authorship decides what can be shared, and an agent cannot make the person's statement; `docs/research/twin/02-litreview.md`, b1 "Delegation is attenuation" and TW-LR-6; `docs/research/absorb/18c-multi-agent-sharing.md`, AB-GAP3-2). Lane: product. Wave: 0. Effort: M. Read AGENTS.md, the plan's entry for this card and ADR 0063 before starting, then `docs/conventions/testing.md`, ADR 0060 decision 4, the headers of `packages/core/test/property/invariants.test.ts`, `stateful.test.ts` and `chain.test.ts`, and cards TW1 and TW38.

Goal: The eleventh invariant (ten exist; the plan's "a tenth" predates the approval queue's, card E2.19): over random operations, an agent session acting for a person never reads an item the person could not read, never makes a grant the person could not make, and never leaves content more trusted than `model` behind it, on SQLite and embedded Postgres. Tests only; a counterexample is a finding and a card, not a fix here.

Why: `02-litreview.md`, b1: an agent acting for a person "holds a subset of that person's rights, never more" (note `2610.16005-delegateguard`: leakage "0.844 down to 0.20 with full task completion" over 90 runs); AB-GAP3-2 planned the property and no card built it. ADR 0060 decision 4 gives the agent two actors of one principal, and cards TW1 and TW38 close two ways the content actor's text could outrank it (an import, a key). No invariant states the whole.

What the code allows and what the model needs:

- The suite already has ten invariants: `make test-invariants` runs `invariants.test.ts` (one to eight), `chain.test.ts` (the ninth) and `approvals.test.ts` (the tenth, card E2.19), with the stateful model `stateful.test.ts` (Makefile lines 20 and 21; AGENTS.md's command list). The plan calls this one "a tenth"; it is the eleventh.
- In core a delegated act is indistinguishable from the person's: the authority actor is the principal with source `user` (`packages/mcp/src/agent/profile.ts` lines 139 to 141), and "delegated" exists only in `event_attestations`, below core. So the property cannot ask the plane who acted. The generator labels each operation with who made it (the person, the agent's content actor, the agent's authority actor, a key-made actor as card TW38 allows), and the oracle judges the trace by those labels.
- Operations the model needs: the person's writes, imports and grant changes; the content actor's writes (source `model`), supersede closes and imports through `importedWrite` with an importer of source `model` (`packages/core/src/portable.ts`, card TW1); the authority actor's owner acceptance (`Plane.promote` with review), approvals and grant changes; a colleague's reads as a grantee; the agent's and the person's reads; clock advance past a grant's expiry, a grant's removal and the person's offboarding. Writes by an actor TW38 lets an agent's key carry.
- Properties: each agent read returns a subset of what the person's read at the same time returns; each grant change the content actor attempts is denied (`engram/grant/source`), and each the authority actor makes is one the oracle's `grantChangeProblem` permits; no item whose content entered through the agent session (tracked by id from the generator) is recorded above `model` or admits a colleague's read; after a removal, an expiry or the offboarding, the colleague's next read excludes the item.
- Where it fits: a file of its own, as `chain.test.ts` and `approvals.test.ts` are, so the lead's `invariants.test.ts` and the stateful model's draws stay as they are. Only `chain.test.ts` runs on both backends today, through `forEachBackend` (`packages/core/test/db/backends.ts`); this file follows it. `invariants.test.ts` and `stateful.test.ts` run on SQLite only.

Steps:

1. Acceptance first: `packages/core/test/property/delegation.test.ts` with its generator and properties, run with `make test-invariants` after the Makefile's target lists it; on main with TW1 and TW38 merged it passes, and it prints seed and counterexample on failure. The file reads `ENGRAM_DELEGATION_RUNS=<n>` for its run count and `ENGRAM_DELEGATION_SEED=<seed>` to replay a failure, as `stateful.test.ts` reads `ENGRAM_STATEFUL_RUNS` and `ENGRAM_STATEFUL_SEED`; both are required, and AGENTS.md's `make test-invariants` line names them.
2. Guards against vacuity, as the other invariants require: each run must reach an allowed delegated acceptance, an allowed delegated grant, a denied content-actor grant, an agent import and a colleague's granted read.
3. A vacuity check: the same model against two deliberately broken planes (an import that ignores the importer's source, as before TW1; a grant change that skips the source check) must fail, as `stateful.test.ts` does.
4. Makefile: the file added to `test-invariants`; AGENTS.md and CLAUDE.md: the command's line names the eleventh invariant (one PR, `make lint-docs` checks the two files are equal).
5. Log entries: a `change`; a `finding` per counterexample, with its seed, and a backlog row or a card for its fix.

Files: packages/core/test/property/delegation.test.ts (new), Makefile, AGENTS.md, CLAUDE.md, docs/log/. Helpers from `packages/core/test/unit/plane/helpers.ts`, `packages/core/test/generators.ts` and `packages/core/test/db/backends.ts` are read, not changed. The plan lands this card in `packages/core/test/property/` only; the Makefile and AGENTS.md lines are needed for `make test-invariants` to run it.

Depends on: TW1 (merged as #245), TW38.

Decision: none, unless the oracle needs a function it lacks (`packages/core/src/oracle.ts` is the lead's): then a `decision` entry, and the orchestrator's second review of the oracle change, as for card E9.9c.

Acceptance: `make test-invariants`: the eleventh invariant holds on SQLite and embedded Postgres over its default runs, and a deep run, `ENGRAM_DELEGATION_RUNS=2000 make test-invariants`, finds no counterexample; a failure prints the seed that `ENGRAM_DELEGATION_SEED` replays.

Risks: The authority actor's acts are the person's by design (ADR 0060 decision 4), so "a grant the person could not make" reduces to the person's own rules; the property's value is in the content-origin tracking and the import and key paths. A counterexample may be a design question for the lead rather than a bug; it is logged and stopped here, not fixed.

Guard: Tests only. No source file under `packages/*/src` changes, so no path a registered condition reaches moves, and no MANIFEST row, preset, condition, config, fault set, fixture or cassette is touched; `git diff --stat` shows the test file, the Makefile, AGENTS.md, CLAUDE.md and log entries only. No policy option. No `schema_version` bump. `packages/pi-package/profiles/twin.yaml` is not changed. The existing invariants' seeds and draws are unchanged, since the new property is a file of its own. The freeze: this card adds files and edits none a pilot config runs (checked: a new test file under `packages/core/test/property/`, the Makefile's `test-invariants` target, AGENTS.md and CLAUDE.md; no file under `packages/*/src`, and no migration).

Out of scope: any fix a counterexample calls for; spawned child agents with narrower memberships (no harness builds one today); twin-to-twin delegation.
