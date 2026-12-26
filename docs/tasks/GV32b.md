# GV32b The governors governed, the behaviour: policy and membership changes recorded, each decision naming the policy's sha256

Status: not started; written on 2026-12-24 by card GV32's builder, as card GV32's second pull request (its steps 2 to 4), so card GV32's schema change could land alone (AGENTS.md rule 5) and this part is tracked by a card of its own; due by gate D, 24 January 2027 (card PC12, docs/roadmap.md, "Phases and gates"). Paths: packages/core/src/plane/governance.ts (new), packages/core/src/plane.ts, packages/core/src/events.ts, packages/core/src/index.ts, packages/core/src/plane/write.ts, packages/core/test/unit/schema.test.ts, packages/core/test/unit/plane/governance.test.ts (new), packages/core/test/unit/plane/guard-plans.test.ts, packages/server/src/workspace.ts, packages/server/src/auth.ts, packages/server/src/keys.ts, packages/server/src/routes.ts, packages/server/src/contract.ts, packages/server/src/disclosure.ts, packages/server/src/guard-stats.ts, packages/server/test/leakage.test.ts, packages/cli/src/registry.ts, packages/cli/src/commands.ts, packages/mcp/src/agent/tools.ts, packages/mcp/skill/engram/references/loops.md, packages/mcp/skill/engram/references/tools.md (by `make skill`), sdk/, packages/ui/src/api/ (by `make api` only), the inspector's timeline (packages/view/src/, packages/ui/src/), docs/decisions/consistency.md, docs/glossary.md, docs/log/.

From card GV32 (ADR 0073, decisions 13 and 17; the plan's section 9) and its schema change, merged first: `MemoryEvent.policy_sha256` (schema version 3, `POLICY_HASH_VERSION`, `eventVersion`, `PolicySha256`) and migration 19's side table `governance_heads` (`kind` `policy` or `membership`, `subject`, `digest`, `state`, `seq`, keyed by kind and subject). Lane: plane. Phase: 5, before gate D. Effort: M. Read AGENTS.md, card GV32, its log entries of 2026-12-24, ADR 0002's amendment of card GV32, ADR 0038, ADR 0042, card GV4 (the reach epoch), card GV23 (`GuardStats.coldNext`), card GV31 (the disclosure classes) and card GV3 (`GUARD_PATH`) before starting.

Goal: who governs is governed, as card GV32's goal (a) to (d) states it. (a) When the opener opens a log under a policy whose sha256 differs from the policy head, it appends one `gate` event (`engram/policy/change`) naming the old and new sha256, the policy's id and version, and the actor who started the process, and replaces the head in the same transaction. (b) When the server rereads a key file, a subjects file or card GV33's group map and an actor's memberships, level or source differ from that actor's membership head, it appends one `gate` event per changed actor (`engram/membership/change`) naming the actor, what was added and what was removed. (c) Under the plane option `governance: { record: true }`, every decision event carries `policy_sha256`. (d) `engram policy history`, `POST /policy/history` and the MCP tool `memory_policy_history` list policy and membership changes to an auditor (a member of the scope the opener names as audit) and each actor's own membership changes to that actor.

Steps:

1. Tests first, each seen to fail: `packages/core/test/unit/plane/governance.test.ts`, on SQLite and embedded Postgres: opening under a changed policy appends one event and opening under the same one none; a membership reread appends one event per changed actor and none when nothing changed; every decision event under the option carries the policy's sha256 and is version 3, and with the option off every event is byte for byte as before; `engram log verify` detects an edited governance event and an edited `policy_sha256`; a membership change raises the reach epoch (card GV4), so a principal snapshot taken before it is not reused.
2. `packages/core/src/plane/governance.ts`: `recordPolicy` and `recordMembership`, through the write queue, each reading its head by key (one index seek on `governance_heads`' primary key) and appending its event and the head's replacement in one transaction; the opener and the server's file readers call them under the plane option, which the opener sets for served and CLI workspaces and research handles never set.
3. Surfaces: the history route, the CLI command, the MCP tool in the `audit` toolset with its skill example; a leak-suite probe; GV31's disclosure classes for the route's fields and for `policy_sha256` on every served event (its `schema_version` ranges then reach 3); `make api`; log entries.

Points left to this card by card GV32's pull request 1 (its finding of 2026-12-24):

- The actor a policy change names: the opener's named actor (`--as`) when there is one, else a stated process principal; never a key, a key's id or a file's content (card GV32's Decision field).
- `GuardStats.coldNext("after_policy_reload")` on a recorded policy change (card GV23's finding of 2026-12-14: "Cards GV4 and GV32 each add one call").
- Card GV10's partition index is rebuilt on a policy change, and card GV32 records it (docs/tasks/GV10.md, Risks): the policy change event is where the rebuild is recorded.
- A rolled-up read event's stub (card GV18) and the `policy_sha256` its full body carried: the rollup file keeps the body; the stub's form is decided and tested here.
- The reread interval of the key and subjects files is stated in the route's notes and the server's help (card GV32's Risks).
- `governance_heads` is a table of the log's own (`TABLES_NOT_PERSON_KEYED`); an offboarding keeps it, since sweeping a person's row would record their configured memberships again as a change at the next reread.

Points left to this card by card GV32's final review (docs/log/2026-12-24-gv32-finding-final-review-points.md):

- A caller may store an item at `schema_version` 3 that holds nothing of version 3 (`Plane.write` keeps a client-supplied version, as GV9 already allowed at 2). Either clamp a caller's item version to `itemVersion(item)` in `Plane.write`, or reword ADR 0002's row in docs/decisions/consistency.md and the glossary's "version split" to "no record above the version a caller gave or the lowest that holds it".
- GV31's constraints in `packages/server/src/disclosure.ts` (lines 199 to 204, 269 and 288) cap event and item `schema_version` at 2; widen them with the first version 3 record, and let the noninterference property's generator write one.
- Commit the zod against JSON Schema matrix (event versions 0 to 4, item versions 1 to 3 and none, with and without `policy_sha256`, labelled and not; 160 cases, all agreeing in the review's probe) as a test in `packages/core/test/unit/schema.test.ts`.
- Show it: a fixture demonstration in which a policy and a key file edit each appear in `engram policy history` with old and new sha256 while `engram log verify` stays OK; a `memory_policy_history` skill example that compares an erasure receipt's `policy_sha256` with the log's events as plain strings; the inspector timeline showing each event's `policy_sha256`, shortened, with policy changes marked.

Depends on: GV32 (its pull request 1, the schema change) merged; GV9, GV1, GV4, GV23, GV31 merged.

Decision: a `decision` entry: the auditor scope, the process principal a policy change names, and that a governance event names the process's starting actor and never a key or a file's content.

Acceptance: `make test-one T=packages/core/test/unit/plane/governance.test.ts` and `make test-invariants`.

How it is shown offline, and what it needs: edit a fixture workspace's policy and key file, restart `engram serve`, `engram policy history` lists both changes; `engram log verify` OK; no model, no network.

How it stays governed: governance events are appended through the same queue and chain as every event; the history is shown to the auditor scope and to each actor for itself. Guard (plan section 4, rule 7, the first case): the option is never set by a research handle, so every registered run's events are byte for byte today's; rerun the configs in the Makefile's `RUNNER_FIXTURES` and `make bench BENCH=gatemem`.

Out of scope: a policy editor; who may edit the files (the operating system's); the directory import (card GV33).

Added on 2026-12-26 by card GV53 (its triage, rows 21 to 23): the three schema version points above (the caller's version 3 write, disclosure.ts's ranges, the zod against JSON Schema matrix) are this card's; why the ranges wait for it is in docs/log/2026-12-25-gv53-decision-disclosure-ranges-to-gv32b.md.
