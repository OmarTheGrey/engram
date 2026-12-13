# GV1 The guard call: one governed call ahead of the model, with stage timings and a decision id

Status: not started. Paths: packages/core/src/plane/guard.ts (new), packages/core/src/plane.ts, packages/core/src/plane/read.ts, packages/core/src/plane/read-reason.ts, packages/core/src/index.ts, packages/core/test/unit/plane/guard.test.ts (new), packages/server/src/routes.ts, packages/server/src/contract.ts, packages/server/src/workspace.ts, packages/server/test/leakage.test.ts, packages/cli/src/registry.ts, packages/cli/src/commands.ts, packages/mcp/src/agent/tools.ts, packages/mcp/test/agent.test.ts, packages/mcp/skill/engram/, docs/decisions/ (amendment to ADR 0060), docs/log/.

From `docs/tasks/govern-plan.md`, phase 0, card 1 of 30 (ADR 0072, decisions 1, 2, 9 and 11; plan sections 2 and 5). Lane: plane. Phase: 0. Effort: M. Read AGENTS.md, the plan and ADR 0072 before starting, then ADR 0009, ADR 0047 and ADR 0060, and `packages/core/src/plane/read.ts` in full.

Goal: `Plane.guard(actor, { question, purpose?, deadline_ms?, at })`, served as `POST /guard`, the MCP tool `memory_guard` and `engram guard <question>`. It returns the admitted, ranked context with exactly `Plane.read`'s semantics (no policy change), a decision id (the id of the read event it appended), the time spent in each of the five stages of ADR 0072 decision 11 (resolve, fetch, filter, rank, record) and `complete` (always true until card GV7). `Plane.read` does not change.

Why: the feedback asks for a guardrails agent (F2) that acts before generation (F7) and does not reveal sensitive information (F3), inside a latency the customer can see (F4). Today the read filter is the guard, but nothing names it, times it or returns what a harness needs before the first token. One call is also what every later card measures (plan section 12, phase 0: "One call to measure").

Steps:

1. Tests first, `packages/core/test/unit/plane/guard.test.ts`, through the real Plane on the fake adapter and on SQLite: a guard returns the same items, explanations, ranks and `filtered` count as `Plane.read` with the same text and time; its decision id is a read event whose explanation rows are the returned items; the stage timings are five non-negative numbers whose sum is at most the whole call, taken from an injected fake timer; with no timer injected the timings are `null` and nothing else differs; a guard that names a purpose or a deadline is refused (`InvalidCallError`, naming cards GV10 and GV7) until those cards land; a guard by an actor who reaches nothing gives an empty context and one read event, the same shape as a guard whose question matches nothing. See each fail first.
2. `packages/core/src/plane/guard.ts`: the guard as a thin wrapper over `filteredRead` (`packages/core/src/plane/read.ts`), split at the five stage boundaries the function already has (the reach and memberships, the candidate match, the read filter, the scoring and sort, the append), each boundary reading the injected timer. The read event's reason gains the clause `; guard` only on a guard (formatted and parsed in `packages/core/src/plane/read-reason.ts`, so `readCounts` and the dogfood report accept it); a plain read's reason is byte for byte today's.
3. The timer: core reads no clock (`scripts/test/core-determinism-rule.test.ts`), so `PlaneDeps` gains an optional `timer: () => number` (monotonic milliseconds), injected at the boundary as `newId` is. The shared opener (`packages/server/src/workspace.ts`) injects `performance.now`; research handles inject none.
4. Surfaces, each only calling core: the route `guard` in `packages/server/src/routes.ts` with `GuardRequest` and `GuardResponse` in `contract.ts` (`acts: "content"`); `engram guard <question> [--purpose] [--deadline-ms]` in the registry; the MCP tool `memory_guard` in a new `govern` toolset; its skill example in `packages/mcp/skill/engram/references/loops.md`, run by `packages/mcp/test/skill-examples.test.ts`; `references/tools.md` by `make skill`; a leak-suite probe of the route; `make api`.
5. The amendment to ADR 0060 (see Decision), and log entries.

Absorbs: nothing.

Files: packages/core/src/plane/guard.ts (new), packages/core/src/plane.ts, packages/core/src/plane/read.ts (stage boundaries only, no behaviour), packages/core/src/plane/read-reason.ts, packages/core/src/index.ts, packages/core/test/unit/plane/guard.test.ts (new), packages/core/test/property/read-reason.test.ts, packages/server/src/routes.ts, packages/server/src/contract.ts, packages/server/src/workspace.ts, packages/server/test/leakage.test.ts, packages/cli/src/registry.ts, packages/cli/src/commands.ts, packages/cli/test/help-main.txt, packages/mcp/src/agent/tools.ts (and `ROUTE_TOOLS`, `TOOLSETS`), packages/mcp/test/agent.test.ts (the govern toolset's budget), packages/mcp/skill/engram/references/loops.md, packages/mcp/skill/engram/references/tools.md (by `make skill` only), sdk/ and packages/ui/src/api/ (by `make api` only), research/results/h1-leakage.json and its MANIFEST row, docs/decisions/0060-mcp-agent-profile.md, AGENTS.md and CLAUDE.md (the `engram guard` line), docs/log/.

MCP (plan rule 8): adds `memory_guard` in a new `govern` toolset, read-only, its context in the memory tag and its ids, rules, timings and decision id in structured content.

Depends on: nothing.

Decision: an amendment to ADR 0060: the `govern` toolset, listed by `--toolsets govern` and in the default agent profile, with its own description budget in `packages/mcp/test/agent.test.ts` beside the 6,800 characters outside the twin toolset and the twin's 4,300, so the guard's tools do not crowd the core toolset. A `decision` entry records it.

Acceptance: `make test-one T=packages/core/test/unit/plane/guard.test.ts`, then `make api-check`. The test shows a guard and a read returning the same items and explanations, and the guard's decision id naming its read event.

How it is shown offline, and what it needs: `engram guard "when is the release freeze?" --as person:sam --member team:eng` on the fixture workspace `fixtures/workspaces/inspector`, no model, no network.

How it stays governed: the guard is `Plane.read` with a name and a clock; it reads as the asker, appends one read event before the context leaves, and changes no rule.

Risks: a reason clause is a new token every reason parser must accept (`readCounts`, `readByIdTarget`, the dogfood report); the stage boundaries inside `filteredRead` must not reorder any statement, or a registered read's event moves.

Guard: plan section 4, rule 7, the second case: decisions byte for byte unchanged. `Plane.read`'s items, explanations, event and reason are byte for byte today's, shown by `packages/core/test/property/read-reason.test.ts` and by the replays below; the only new behaviour is behind a new call no registered config makes. No policy option, no `schema_version` bump. The one unregistered row that moves is `research/results/h1-leakage.json`, for the route's probe, with `make test-repro` on the row and a `measurement` entry. Rerun before the pull request: each of the 14 configs in the Makefile's `RUNNER_FIXTURES` replayed (`make run CONFIG=research/configs/<name>.json`, a cassette miss an error, zero new calls) and `make bench BENCH=gatemem`. Pilot-run code it edits, for its `change` entry: `packages/core/src/plane/read.ts`, `read-reason.ts`, `plane.ts`, `index.ts`, `packages/server/src/routes.ts` and `contract.ts`.

Out of scope: the deadline (GV7); a purpose (GV10); any speed-up (GV3 to GV6); a model call of any kind.
