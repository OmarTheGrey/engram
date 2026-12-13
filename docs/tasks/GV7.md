# GV7 The deadline: ranking stops with what it has, no check is skipped, and the cut is recorded

Status: not started. Paths: packages/core/src/plane/guard.ts, packages/core/src/plane/read.ts, packages/core/src/plane/read-reason.ts, packages/core/src/plane.ts, packages/core/src/oracle.ts, packages/core/test/property/deadline.test.ts (new), packages/server/src/contract.ts, packages/server/src/routes.ts, packages/cli/src/registry.ts, packages/mcp/src/agent/tools.ts, Makefile, AGENTS.md, CLAUDE.md, docs/log/.

From `docs/tasks/govern-plan.md`, phase 1, card 7 of 30 (ADR 0072, decisions 4 and 11; plan section 3, goal 3, and section 5: "That is the balance, set per call and recorded"). Lane: plane. Phase: 1. Effort: M. Read AGENTS.md, the plan and ADR 0072 before starting, then ADR 0009 and card GV1.

Goal: `deadline_ms` on the guard and on `Plane.read` (`ReadQuery`, optional). The reach, grant, clearance, status, ttl and validity checks run on every candidate whatever the deadline; only the rank stage stops when the injected timer passes the deadline, returning the admitted items it has scored, in score order. The result carries `complete: false` and the read event's reason the clause `; cut at deadline after <n> of <m> admitted`, never naming an item. A thirteenth invariant: the result under a deadline is a subset of the result without one, at the same projection, and no admitted item under a deadline was refused without one, nor the reverse.

Why: the customer would trade accuracy for latency, and a supervisor asked for balance (F4); the plan puts that trade in stage 4 alone, so latency costs recall and never confidentiality (ADR 0072, decision 4). A deadline that silently skipped a check would make the fast answer the leaky one.

Steps:

1. Tests first. `packages/core/test/property/deadline.test.ts`, on SQLite and embedded Postgres, added to `make test-invariants`'s list (Makefile line 21) and its AGENTS.md line: over random stores, actors and queries, with a fake timer that passes the deadline at a random candidate, the deadline's items are a subset of the no-deadline items with the same explanations; every candidate the filter refuses without a deadline is refused with one; `complete` is false exactly when the ranking stopped; the reason's clause parses back (`read-reason.ts`) and names counts only. A unit case: a deadline of 0 returns an empty context with `complete: false` and one read event (fail closed, plan rule 4). See each fail first.
2. `read.ts` and `guard.ts`: the filter stage runs to the end; the rank stage scores admitted items in a fixed order (candidate id, as today's stable sort) and stops at the deadline; the returned items are the scored ones in score order. Because the cut depends on the timer, the event records it, so a replay of the log reads the cut instead of recomputing it.
3. The read request (`contract.ts`), `engram read --deadline-ms` and `engram guard --deadline-ms`, `memory_read` and `memory_guard` take the field; card GV1's refusal of a deadline is lifted. `make api`; the skill example of `memory_guard` with a deadline. Log entries.

Absorbs: nothing.

Files: packages/core/src/plane/guard.ts, packages/core/src/plane/read.ts, packages/core/src/plane/read-reason.ts, packages/core/src/plane.ts, packages/core/src/oracle.ts, packages/core/test/property/deadline.test.ts (new), packages/core/test/property/read-reason.test.ts, packages/server/src/contract.ts, packages/server/src/routes.ts, packages/server/test/leakage.test.ts, packages/cli/src/registry.ts, packages/cli/src/commands.ts, packages/mcp/src/agent/tools.ts, packages/mcp/skill/engram/references/loops.md, packages/mcp/skill/engram/references/tools.md (by `make skill` only), sdk/ and packages/ui/src/api/ (by `make api` only), Makefile, AGENTS.md, CLAUDE.md, docs/log/.

MCP (plan rule 8): `memory_guard` and `memory_read` gain an optional `deadline_ms`; the structured content says `complete` and how many admitted items were ranked.

Depends on: GV1, GV2.

Decision: a `decision` entry: the order in which the rank stage scores (candidate id), so the subset under a cut is reproducible from the event; and that a deadline is relative to the call's start on the injected timer, since core reads no clock.

Acceptance: `make test-invariants` with `test/property/deadline.test.ts` in its list; `make test-one T=packages/core/test/property/deadline.test.ts`; `make api-check`.

How it is shown offline, and what it needs: the property with a fake timer; card GV2's cells with deadlines of 5, 10 and 20 ms reporting recall against the no-deadline result, no model, no network.

How it stays governed: every check runs on every candidate; only ranking stops; the cut is in the read event.

Risks: a deadline cut is non-deterministic across machines, which is why the event records it and the invariant is a subset, not an equality. A deadline shorter than the filter stage returns nothing: the answer is empty and says so, never partial before the filter.

Guard: plan section 4, rule 7, the first case: `deadline_ms` absent, which every registered config is, leaves the read and its reason byte for byte today's, shown by `packages/core/test/property/read-reason.test.ts`, the replays below and `make test-repro` on the MANIFEST rows whose scripts call `Plane.read`. No policy option, no `schema_version` bump (`ReadQuery` is never persisted). Rerun before the pull request: each of the 14 configs in the Makefile's `RUNNER_FIXTURES` replayed (`make run CONFIG=research/configs/<name>.json`, a cassette miss an error, zero new calls) and `make bench BENCH=gatemem`. Pilot-run code it edits, for its `change` entry: `packages/core/src/plane/read.ts`, `read-reason.ts`, `plane.ts`, `packages/server/src/contract.ts` and `routes.ts`.

Out of scope: a deadline on writes; a deadline that skips the filter; adaptive deadlines.
