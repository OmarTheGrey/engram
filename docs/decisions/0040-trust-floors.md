# ADR 0040: Trust floors: an unattested write lands at the least trusted kind, and a less trusted source never changes or removes a more trusted item; both opt-in

Status: accepted, 2026-11-21, under the lead's delegation of that day (`docs/tasks/lead-decisions.md`, item 51, option a); the lead may overturn it
Deciders: the orchestrating session, under the lead's delegation of 2026-11-21; drafted by the absorb plan (`docs/tasks/absorb-plan.md`, cards E2.7, E2.8 and E2.11)
Supersedes: nothing. It amends ADR 0004 (decision D4: the plane sets provenance when the harness names a source) and ADR 0025 (the eviction order).

## Context

- **A write with no attested source keeps what it claims.** Under ADR 0004's decision D4, `Plane.write` replaces an item's provenance kind with the actor's `source` when the harness set one. When it set none, the caller's claim stands (`withPlaneProvenance`, `packages/core/src/plane/write.ts`). The pi extension, the CLI, the MCP server, the Claude Code hook and adoption each set a source. The HTTP API does not: `packages/server/src/routes.ts` passes the request body's actor to `Plane.write`, so an HTTP client may send no source, or any source. A library caller can do the same.
- **Trust may not protect an item from a less trusted writer.** The source-level readers of the GitHub sweep reported that budget eviction chooses its victim without regard to the victim's provenance kind, and that a rewrite can lower an item's kind. This was found by reading and is unconfirmed. Card E2.7 tests both before anything is changed.
- **What others do.** dent8 denies any operation by a lower authority on a higher authority's record, with an exhaustive lattice test. Veracium floors an unattested write to the least trusted kind.
- **What already holds.** Since card RV4, adoption never records a kind more trusted than the plane holds for the id (invariant 6). Since card RV7, only the owner rewrites a granted item or moves an item.
- **Constraint.** The registered conditions of H1 to H4 were specified with today's behaviour.

## Decision

1. **Prove first.** Card E2.7 commits the counterexample tests. This ADR's second part is acted on only for what those tests confirm.
2. **The floor, `trust.unattested_floor`.** When on, a write whose actor has no `source` is recorded at the least trusted provenance kind, with a reason that says so, whatever the caller claimed. It reaches library callers and HTTP clients that send no source.
   - **Its limit.** On the HTTP API the source is self-asserted, as the actor id is (ADR 0027: loopback only, no authentication). A client that sends `source: user` is believed, and the floor does not change that. Verified actors close it (card E8.12): its ADR maps a token to an actor and a source, and ignores a source sent by the client. Until then the limit is stated in `docs/architecture.md`.
3. **Protection, `trust.protect_trusted`.** When on, a rewrite or a retire of an active item by a source less trusted than the item's kind is denied (`engram/write/downgrade`), and a budget eviction never chooses a victim more trusted than the write that triggered it. If no eligible victim remains, the triggering write is denied, with the reason.
4. **The owner is exempt.** The item's owner, acting with source `user`, may always rewrite or retire their own item.
5. **The trust order is the one core already has**: `TRUST_ORDER` in `packages/core/src/policy/promotion.ts`, which promotion and adoption (`leastTrusted`, card RV4) use. This ADR adds no second order.
6. **Opt-in, and off in the registered presets.** Both options default to off. The presets of H1 to H4 are unchanged, and a test asserts their decisions are byte-identical. A new preset turns both on.
7. **An eighth invariant.** With the options on: no committed item is more trusted than its actor's attested source, and no allowed write, eviction or retire by a less trusted source changes or removes a more trusted active item unless its owner acted.
8. **If a confirmed gap can change a registered number,** that is reported to the lead before the `prereg-v1` tag, as a finding, and the lead decides whether the registered conditions are amended.

## Alternatives considered

- **Fix the default.** The safest behaviour for a new user. It would move registered conditions and every fixture that relies on claimed provenance. It can become the default in a later schema version, after Gate D.
- **Refuse any write with no source.** Stricter than a floor, and it breaks every library caller and test that writes directly. The floor keeps them working at the lowest trust.
- **Leave eviction alone and raise budgets.** It hides the problem rather than fixing it: an agent could still push a person's memory out by writing enough.
- **Do nothing and document it.** ADR 0004 already documents the first behaviour. The thesis claims source isolation, and an examiner who reads the code will ask.

## Consequences

- Cards E2.8 (the schema options) and E2.11 (the behaviour and the invariant) follow.
- A workload under the new preset may see writes denied where today an old trusted item would be evicted. `engram simulate` shows the difference before anyone adopts it.
- Whether the eighth invariant belongs to Part I of the thesis is decided after Gate C.
- Verified actors (card E8.12) complete the floor on the HTTP API, where the source is self-asserted until then. Card E2.11 lands in W13 and card E8.12 in W17, so for those weeks the limit stands and is stated.

## Sources

- `docs/research/absorb/19-github-scout.md`, findings GH-38 and GH-39; `docs/research/absorb/04-security.md`.
- ADR 0004 (decision D4); ADR 0007; ADR 0025; cards RV4 and RV7.
- dent8's ADR 0011; Veracium's unattested-write floor.
- `docs/tasks/lead-decisions.md`, item 51.

## Amendment, 2027-01-02 (card GV54, item 22): an item held for review is shielded too

Decision 3 shields active items. A person's write held for review was no such item, so under `trust.protect_trusted` an agent, or a tool, that may write in the scope could replace the person's words while they waited. The replacement was held in its turn under its own kind, so nothing landed unseen. But the reviewer was asked about other words than the person's, and the person's were gone from the queue.

1. **`protect_trusted` keeps a held item as it keeps an active one**: a source less trusted than the item's kind neither rewrites nor retires it (`engram/write/downgrade`). Its owner acting as user may, as before. So may a source as trusted, whose rewrite opens a new request.
2. **What moves.** Only a policy with the option on: `medium-trust`, and any an operator writes. Strict, medium and permissive do not have it, and decide as before.
3. **The eighth invariant** now speaks of active and held items, and the oracle judges both.
4. **The ceiling's comparison loses its one exception**: a stricter policy that holds a write no longer allows a rewrite the looser one refuses.

Leaving it was considered: the approval pins the version it read, so no approval lands on other words. It was rejected because a review is worth what its reader is shown, and an agent could empty a person's queue of what the person wrote.
