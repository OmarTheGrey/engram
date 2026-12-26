# GV34b Why not, for an audience: why a guard naming an audience leaves an item out

Status: not started; written on 2026-12-25 from card GV34's review, so the part card GV34 did not build has a card of its own; due by gate D, 24 January 2027 (card PC12, docs/roadmap.md, "Phases and gates"). Paths: packages/core/src/plane/explain-absent.ts, packages/core/test/unit/plane/audience.test.ts, packages/server/src/contract.ts, packages/server/src/routes.ts, packages/server/test/leakage.test.ts, packages/server/test/noninterference-kit.ts, packages/cli/src/registry.ts, packages/cli/src/commands.ts, packages/mcp/src/agent/tools.ts, packages/mcp/skill/engram/references/loops.md, sdk/ and packages/ui/src/api/ (by `make api` only), docs/log/.

From card GV34 (docs/log/2026-12-25-gv34-finding-batch-and-why-not.md). Lane: plane. Phase: 3, before gate D. Effort: S. Read AGENTS.md, card GV34 and its log entries, card E2.17, card GV7's guard form of the why-not and ADR 0047 before starting.

Goal: `engram explain --absent <id> --guard --audience <id,...>`, `POST /explain-absent` with `guard: { audience }` and the MCP tool `memory_why_not` with `audience` explain the guard the asker would get for that audience. Today they take none: they explain the guard the asker would get alone, so an item only the audience keeps out is reported as returned. The answer gains one stage, `audience`, between the reach and the candidates.

What it may say: that the audience as a whole keeps the item out, with the rule (a member does not reach it, or the lowest clearance among them stops below it), and never which member, whether by a grant or a withhold: naming one would answer `who-can-read` for a reader who is not the item's owner. It is answered only to an asker who may read the item by id, as today; an unresolved id refuses it in card GV34's one sentence.

Steps:

1. Tests first, each seen to fail: an item the audience excludes is explained by the audience stage and not as returned; the answer is the same whichever member excludes it and by whichever of the four ways (scope, grant, withhold, clearance); an asker who may not read the item is refused as for an unknown id; the why-not agrees with the guard over random audiences.
2. `explain-absent.ts` passes the audience to the guard decision it already runs unrecorded (`decideUnrecorded`, `ReadHooks.audience`) and reports the stage by `policy/audience.ts`.
3. Surfaces, `make api`, the skill example, the leak suite's and the noninterference kit's probes with a resolved audience, log entries.

MCP (plan rule 8): `memory_why_not` takes `audience`.

Depends on: GV34.

Decision: a `decision` entry: the stage's wording, and that it never names a member.

Acceptance: `make test-one T=packages/core/test/unit/plane/audience.test.ts`; `make api-check`; `make test-invariants`.

How it is shown offline, and what it needs: the card GV34 demonstration's workspace, `engram explain --absent <sam's note> "the reorg date?" --guard --audience person:ana`; no model, no network.

How it stays governed: nothing is told that comparing two guards, with the audience and without, does not already tell the asker.

Guard: plan section 4, rule 7, the first case: no registered run calls the why-not, and without `audience` its answer is byte for byte today's.

Also here, found when card GV34 was stacked on card GV35 (docs/log/2026-12-26-gv34-failure-replay-without-its-audience.md), each a caller of the guard that cannot name an audience or replay one:

- `memory_simulate` leaves a guard that named an audience out and counts it. A guard step that carries its members (as the workload's named actors, resolved by the server that replays it, never by the session) would let it be replayed; the report says which guards an audience narrowed.
- The kit, the AI SDK middleware and pi's recall (card GV35's `guard` option) take no `audience`, so an application answering a channel through them guards for its asker alone. The option gains one, an id list or a function of the call, and an id the server cannot resolve fails the call: never a guard without the audience in its place.

Out of scope: naming the member; a why-not for a colleague's guard.
