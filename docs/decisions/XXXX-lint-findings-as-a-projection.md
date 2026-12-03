# ADR XXXX: Open lint findings are a projection over the log; a later allowed change to the item answers a finding, and each resolve action is a governed write of its next version

Status: proposed, 2026-12-03
Deciders: drafted by card E8.7; for acceptance under the lead's delegation
Supersedes: nothing. It builds on ADR 0003 (the log is the source of truth), ADR 0008 (lints, each finding an event), ADR 0004 (decision D4: the plane sets provenance from the actor's source), ADR 0009 (decision D5, what an answer reveals), ADR 0027 (the route table) and ADR 0053 (the approval queue as a projection); it amends none of them.

## Context

- Card L1 records every lint finding as a `lint` event: its id is the finding's, its reason carries `<lint_id> (<severity>): <message>; evidence: <evidence>`, and its policy id is `<policy>/lint/<lint_id>`. Nothing records whether a finding was dealt with, and MemoryEvent has no field for it (AGENTS.md rule 5).
- Card E8.7 asks for a findings view with three resolve actions (retire, edit scope, add provenance), each writing an event. The inspector calls only the generated client (ADR 0027), and no route served open findings or a resolve action.
- ADR 0053 made the approval queue a pure function of the log, not a table. Findings face the same choice.
- No Plane call retires one active item on a member's word: `retain` retires only what is expired or over budget, `refuse` only a held candidate. A write may land a version with status `retired`; the read filter returns only active items.

## Decision

1. **Events only.** A finding's state is a pure function of the log (`findingsOf` in `packages/core/src/plane/findings.ts`): no table, no flag, no event field, no schema change.
2. **What closes a finding.** An allowed `write`, `update`, `promote`, `retire` or `evict` naming its item answers every finding open on the item, whatever the change: a finding is about the version the lint read, and the next lint judges the new version afresh. A deny, an ask, a `gate` event or a read answers nothing, so a refused resolve leaves the finding open. A later allowed `lint` event of the same lint on the same item restates it: the earlier closes as restated and the later is the open one, so a lint run twice lists its finding once.
3. **What a viewer is shown.** The open findings whose lint event visibleEvents gives the viewer (a member of the linted scope whose level the read matrix lets read it). Openness is judged over the whole log, since a move is a write whose event names only its target scope and a member of the old scope would otherwise keep a finding open forever; that tells the member only that the item changed or left, which its own read already shows, and no field of the answering event is shown. A finding carries its item, disclosed as every answer discloses one, only when the read filter would return the item to the viewer now; otherwise its id alone.
4. **Resolving is a governed write.** `resolveFinding` takes an open finding the actor may see and one action, builds the item's next version from the projection (same id, version plus one, no store_ref) and writes it through `Plane.write`, so the write gate decides it and one event records it with its reason and policy id. Retire lands the version with status `retired`; edit scope moves it (the gate lets only its owner, a member of both scopes, do so); add provenance sets the ref, and the session entry id or model when given, with the hash of the item the ref names when the actor may read it. As on every write the plane sets the provenance's kind and actor from the actor's source (ADR 0004, decision D4).
5. **An id that names no open finding the actor may see** (unknown, closed, out of its sight, or an item's id) is refused with one error and one message, `UnknownFindingError`, which the HTTP API answers 404, before the log is touched.
6. **Surfaces.** `POST /api/v1/findings` and `POST /api/v1/findings/resolve` (ADR 0027's table, `make api`), and the inspector's view at `#/findings`. The CLI, the TUI and MCP are not built here.

## Alternatives considered

- **A resolution event or flag.** A `lint` event whose reason says "resolved", or a side table, would record intent, but a resolution that is not a change to the item would close a finding whose cause still holds; rejected under ADR 0003 and decision 2.
- **Only an action-specific answer closes a finding** (a retire answers any finding, a move only a class mismatch, a provenance edit only missing provenance or an orphan). It would keep a finding open after an unrelated grant change, but it is a second, lint-specific rule beside the lint itself; the next lint run answers the question exactly. Rejected for decision 2.
- **The projection over the viewer's visible events only.** Rejected: a move out of a scope would leave its old members a finding no event they can see ever closes (decision 3).
- **A new `Plane.retire`.** A retire with its own op and rule would keep the item's provenance and count for the retired-content rule (ADR 0025), which a written `retired` status does not (review finding P4-3). It is a new governed power over another member's item and an invariant to state; it is left as a backlog row rather than decided in a surfaces card.
- **The inspector builds the next version itself.** The inspector sees an item through disclosedItem, with grants narrowed for anyone but its owner, so a version built there would change the grants and be refused; and the build is logic, which belongs in core (AGENTS.md rule 1).

## Consequences

- The open list is deterministic in (log, viewer, time), and a replay of the log rebuilds it.
- A resolve by a user records the resolver as the version's provenance actor, with kind `user`: a member who retires or moves an agent's item attests the new version. A retire through the write path is not a retire event, so the retired-content rule does not keep a model from restating the retired content (backlog row "A retire that keeps provenance").
- Card E9.3 (knowledge screens, conflict resolution) can build on the same projection and routes.
- Changing this decision needs a new ADR and a `decision` log entry.

## Sources

- `docs/tasks/E8.7.md`, `docs/decisions/0053-approval-queue-as-a-projection.md`, `docs/decisions/0008-two-tier-lints.md`, `docs/decisions/0025-retention-semantics.md`, `packages/core/src/plane/lint.ts`, `packages/core/src/visible.ts`
