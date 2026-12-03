# ADR XXXX: Open lint findings are a projection over the log; a later change to the item or a later run of the lint closes a finding, and each resolve action is a governed write of the item's next version that changes no provenance but to lower it

Status: proposed, 2026-12-03
Deciders: drafted by card E8.7; for acceptance under the lead's delegation
Supersedes: nothing. It builds on ADR 0003 (the log is the source of truth), ADR 0008 (lints, each finding an event), ADR 0004 (decision D4: the plane sets provenance from the actor's source), ADR 0009 (decision D5, what an answer reveals), ADR 0026 (source isolation and promotion), ADR 0027 (the route table), ADR 0049 (decision 4: acceptance never raises trust or provenance) and ADR 0053 (the approval queue as a projection). It refines two: ADR 0008, whose lint run leaves no event when it finds nothing, gains an opt-in run record (decision 2); and ADR 0025's P4-3 bullet with ADR 0010's "items are retired by event", since a resolve's retire is a member's deliberate retire written as a status, which the retired-content rule does not count (decision 4, Consequences).

## Context

- Card L1 records every lint finding as a `lint` event: its id is the finding's, its reason carries `<lint_id> (<severity>): <message>; evidence: <evidence>`, and its policy id is `<policy>/lint/<lint_id>`. A run that finds nothing appends nothing. Nothing records whether a finding was dealt with, and MemoryEvent has no field for it (AGENTS.md rule 5).
- Card E8.7 asks for a findings view with three resolve actions (retire, edit scope, add provenance), each writing an event. The inspector calls only the generated client (ADR 0027), and no route served open findings or a resolve action.
- ADR 0053 made the approval queue a pure function of the log, not a table. Findings face the same choice.
- No Plane call retires one active item on a member's word: `retain` retires only what is expired or over budget, `refuse` only a held candidate. A write may land a version with status `retired`; the read filter returns only active items.
- None of the three actions changes the content. The repository's other content-unchanged transitions keep the provenance: a close (card E2.15, `keptOnClose`), an owner's acceptance (ADR 0049, decision 4), adoption and the import cap (the least trusted kind).

## Decision

1. **Events only.** A finding's state is a pure function of the log (`findingsOf` in `packages/core/src/plane/findings.ts`): no table, no flag, no event field, no schema change.
2. **What closes a finding.** Any of:
   - an allowed `write`, `update`, `promote`, `retire` or `evict` naming its item (answered), whatever the change: a finding is about the version the lint read;
   - a later allowed `lint` event of the same lint on the same item (restated: the later is the open one, so a lint run twice lists its finding once);
   - a later run record over its scope that names its lint (cleared). `Plane.lint(..., { recordRun: true })` appends, before its findings and in the same transaction, one `lint` event with no item under `engram/lint/run` whose reason names the scope and the lints that ran (`lint run over <scope>: <ids>`). A finding the run still reports opens again as the run's own; one it no longer reports, because its cause went away through another item or a policy change, stays closed. A model lint is named only when every unit it sent was judged, a pass or a flag: a refused, malformed or ungrounded reply judged nothing, so that run names no such lint and leaves its earlier findings open. The record is off unless asked for: the HTTP route `/lint`, through which every product surface lints, asks; the registered research call sites never do, so their logs and results are unchanged.
   A deny, an ask, a `gate` event or a read closes nothing, so a refused resolve leaves the finding open.
3. **What a viewer is shown.** The open findings whose lint event visibleEvents gives the viewer (a member of the linted scope whose level the read matrix lets read it), each with the message and evidence of that event as visibleEvents shows it. Openness is judged over the whole log, since a move is a write whose event names only its target scope and a member of the old scope would otherwise keep a finding open forever. What that tells the member is that one item it already knows by id changed, left its scope or stopped being found: for an item it may read, its own read shows as much; for one the read filter withholds (past its ttl or validity) it is that fact alone, and no field of the closing event is shown. A finding carries its item only when the item rule of visibleEvents (`itemVisibleTo`) admits it, disclosed as every answer discloses one; otherwise its id alone.
4. **Resolving is a governed write decided in its own queue slot.** `resolveFinding` takes an open finding the actor may see and one action. Inside its write-queue slot (`plannedWrite`, `packages/core/src/plane/write.ts`), after every write queued before it has landed, core reads the projection again; when the finding has closed or its item's head is no longer the version the lint read, the resolve is one deny event under `engram/finding/stale`, recorded under the finding's own scope (the item's scope now may be the destination of a move the resolver cannot see), and nothing is written (as ADR 0053, decision 5, asks again in the commit's transaction). Otherwise core builds the item's next version (same id, version plus one) and the write gate decides it, with the commit's own staleness check across handles:
   - retire lands the version with status `retired`, judged at the resolver's own source;
   - edit scope moves it, judged at the less trusted of the item's kind and the resolver's source, so model content leaving a person scope meets source isolation (ADR 0026) and only its owner, a member of both scopes, may move it;
   - add provenance sets the ref, and the session entry id or model when given, the hash then the strict content hash of the item the ref names when the read filter admits it for the actor, judged as edit scope is.
   Each records the item's provenance actor and the less trusted of its kind and the kind the gate judged: a resolve changes no content, so it never raises trust or reattributes the content (as a close and ADR 0049, decision 4). A model item stays model-kind, so the missing-provenance lint is answered only by naming its model.
5. **The answer shows what the read filter shows.** Core, not the resolver, supplied the version's content, so the answer's item and its events' items are shown only when the item rule of visibleEvents admits them for the resolver, and then disclosed as every answer discloses one: a resolve on a finding whose item is past its ttl tells nothing of the content.
6. **An id that names no open finding the actor may see** (unknown, closed, out of its sight, or an item's id) is refused with one error and one message, `UnknownFindingError`, which the HTTP API answers 404, before the log is touched.
7. **Surfaces.** `POST /api/v1/findings` and `POST /api/v1/findings/resolve` (ADR 0027's table, `make api`), and the inspector's view at `#/findings`, where no action is preselected and a retire asks first, naming the item and its owner. The CLI, the TUI and MCP are not built here.

## Alternatives considered

- **A resolution event or flag.** A `lint` event whose reason says "resolved", or a side table, would record intent, but a resolution that is not a change to the item would close a finding whose cause still holds; rejected under ADR 0003 and decision 2.
- **Re-running the finding's lint when listing.** It would close a finding whose cause went away with no record, but the list would then depend on the viewer's reach and the clock rather than on the log, and two members could see different lists for one log; the run record keeps the list a function of the log (decision 2).
- **A run record on every lint.** It would change the logs the registered H3 runs write; opt-in keeps them as they are.
- **Only an action-specific answer closes a finding.** A second, lint-specific rule beside the lint itself; the run record answers the question exactly. Rejected for decision 2.
- **The projection over the viewer's visible events only.** Rejected: a move out of a scope would leave its old members a finding no event they can see ever closes (decision 3).
- **The resolver's own provenance on the next version,** as on any write (ADR 0004, D4). Rejected (decision 4): it records a person as the author of an agent's text, and lets a click carry model content out of a person scope past ADR 0026.
- **A new `Plane.retire`.** A retire with its own op and rule would count for the retired-content rule (ADR 0025), which a written `retired` status does not (review finding P4-3). It is a new governed power over another member's item and an invariant to state; it is left as a backlog row.
- **The inspector builds the next version itself.** The inspector sees an item through disclosedItem, with grants narrowed for anyone but its owner, so a version built there would change the grants and be refused; and the build is logic, which belongs in core (AGENTS.md rule 1).

## Consequences

- The open list is deterministic in (log, viewer, time), and a replay of the log rebuilds it.
- A finding closes after a clean run only for runs that record themselves (the HTTP route); a lint called in process without `recordRun` leaves earlier findings open until their item changes or the lint reports them again.
- A resolve's retire is a written status, not a retire event, so the retired-content rule does not keep a model from restating the retired content (ADR 0025 P4-3 holds as written; backlog row "A retire that keeps provenance", narrowed to that rule).
- Every member who may lint a scope is admitted the same items of it by the read filter at one time, so a run record judges a finding as any other member's run would; what differs is only the clock (a run at another time) and the in-process `scope-registered` reach, which no product surface passes and which never records a run.
- Card E9.3 (knowledge screens, conflict resolution) can build on the same projection and routes.
- Changing this decision needs a new ADR and a `decision` log entry.

## Sources

- `docs/tasks/E8.7.md`, the review of card E8.7 (findings E8.7-1 to E8.7-11), `docs/decisions/0053-approval-queue-as-a-projection.md`, `docs/decisions/0008-two-tier-lints.md`, `docs/decisions/0025-retention-semantics.md`, `docs/decisions/0026-promotion-corroboration-and-review.md`, `docs/decisions/0049-owner-accepts-in-own-person-scope.md`, `packages/core/src/plane/lint.ts`, `packages/core/src/plane/write.ts`, `packages/core/src/visible.ts`
