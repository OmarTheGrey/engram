# ADR XXXX: A scope diff is the read filter at two points, shown as the timeline shows; members of the scope only, no event

Status: proposed, 2026-12-03
Deciders: drafted by card E8.10; for acceptance under the lead's delegation
Supersedes: nothing. It builds on ADR 0003 (the log is the source of truth; card E1.3's `itemsAt`), ADR 0005 (bi-temporal validity), ADR 0009 (decision D5, what a read reveals), ADR 0010 (erasure keeps ids, redacts content), ADR 0027 (the route table and its amendment of card RV5: a request names no time of its own) and ADR 0047 (the by-id rule), with cards RD1 and RD2 (`packages/core/src/visible.ts`); it amends none of them.

## Context

Card E8.10 shows one scope at two points of the log: which items were added, removed and changed between them. Card E1.3 rebuilds the item set at any seq, but nothing chose:

- who may ask, and whether a grant on one item of a scope lets a non-member diff the scope;
- whose rights decide each side: the log keeps no history of memberships or of the policy, only of items;
- what a point is: a seq, a time, or both, and the time each side is judged at;
- what of a version the viewer may see now: the timeline (`visibleEvents`) withholds an event's item unless the read filter would return it now (finding R3-4), so a retired item's content is shown on no surface;
- whether asking is a decision that appends an event (AGENTS.md rule 3).

## Decision

1. **Members of the scope only.** `scopeDiff` answers an actor who may read the scope as a member (`readableScope`), the audience of the scope's timeline. Anyone else, a grantee of some of its items included, gets one refusal, word for word but for the scope, whether or not it holds anything, as who-can-read refuses a scope. Grants never decide a side.
2. **Today's viewer and policy, the items as they stood.** Each side is the scope's items in the snapshot at that point that the read filter admits to the viewer as it asks now, under the policy the plane holds now, at that point's time: status, ttl and validity window as they stood. A member who joined after the first point sees it as a member, as its timeline already shows the scope's older events.
3. **A point is a seq or a time, placed by the events the viewer sees.** Every position and clock a side reports or is cut by comes from the events the viewer's timeline shows (`eventVisibleTo`), never from another scope's (review finding E8.10-1): a seq is the log after that event, reported as the last event at or before it the viewer sees and judged at the highest ts among those; a time is the log up to the first event the viewer sees whose running head passes it, judged at that time, so an event appended later with an earlier ts is never folded into a state that never held it, and another scope's event neither moves a side's clock nor cuts it. The fold applies every event; only the scope's events change its items, and the timeline shows a member every one of them: a write that moves an item out of a scope records `scope_from: null`, so since card E8.10's verification (V-1) `visibleEvents` derives the scope it left from the item's previous version and shows the move to that scope's members, as a move out without its target, item, rule id or reason when they may not read where it went, and the diff counts it as the timeline shows it (`visibleInLogOrder`). Omitted, the first point is a day before now and the second is now, where now is the read's access time (never before the log's head). A time after now, a seq past the last event, or a first point that lies after the second (by seq, by time, or resolved; review finding E8.10-4) is refused with 400: the diff tells history, from the earlier point to the later. The inspector starts the first point at the viewer's last visit to that scope's diff, kept in the browser only: the time its last comparison up to now was judged at (review finding E8.10-5).
4. **Versions as the timeline shows them.** A version is shown only when the timeline would show it now (`itemVisibleTo`), and then through `disclosedItem` (RD1's grants and lineage). A removed item closed now is named by its id and the stage that took it out (the read filter's check, an erasure, a move), never an instant of it, as explain-absent tells a member. An erased item's versions are the log's redacted copies. A changed item lists the fields that differ only when both its versions are shown. Every shown version is the item of an event the timeline shows the viewer, which a property test checks.
5. **No event.** The diff changes nothing. It decides only what the timeline's rule already decides, and records no event for, as who-can-read's refusal records none: whether the viewer reads the scope as a member, and which versions the read filter would show it now. Its sides' positions and clocks come from the viewer's own timeline, and every version it shows is one the timeline shows. So it appends no event, as `POST /events`, who-can-read and explain-absent append none (review finding E8.10-9). With `from` before the first event it gives a member every item of the scope it may read now, as `POST /events` already gives every shown event's item; if the inspector's audit ever needs reads of either recorded, both change together (a lead item, not raised).
6. **One pass.** Both points come from one fold of the log (`snapshotsAt`, the projection rule `itemsAt` folds), linear in its events.

## Alternatives considered

- **Let a grantee diff the items its grants admit.** It would need a rule for a grant added or removed between the points, and a grantee sees no events of the scope today; a diff would tell it when its access began or ended, which no surface tells it now.
- **Judge each side with the rights of that time.** The log keeps no memberships, so only grants could be judged then; that would make a revoked grant bring back content, which ADR 0027's amendment (card RV5) refuses for reads.
- **Show a removed item's content to a member.** The diff would then show a member what the timeline withholds from it; if the lead wants that, finding R3-4's rule changes for both surfaces at once (a backlog row).
- **Record each diff as a read event.** A read event's `item_ids` would name items the read filter does not admit now, which the invariants' oracle judges as a leak; and the diff shows no more than the timeline, which records nothing.

## Consequences

- `packages/core/src/diff.ts` (`scopeDiff`, `diffSides`, `changedFields`), `packages/core/src/replay.ts` (`snapshotsAt`), `POST /diff` in `packages/server/src/routes.ts`, `packages/view/src/diff.ts` and the inspector's `#/diff` (`packages/ui/src/ScopeDiff.tsx`).
- The leak suite probes the route (`packages/server/test/leakage.test.ts`): every probe actor is refused alike for a scope holding canaries and one holding none.
- The CLI and the TUI do not offer the diff yet (a backlog row).
- The timeline (`visibleEvents`, `POST /events`) shows a write that moves an item out of a scope to that scope's members (V-1); the events route derives it from the whole log and cuts its page after. A move out is shown under the fixed rule id `engram/timeline/moved-out` and a fixed reason, never the write's own rule id or reason, which could name a content guard's verdict on the moved version or the level of the scope it went to (second verification, V2-1); ADR 0027's timeline rule is amended to say so.
- The inspector reads no lanes on `#/diff` (review finding E8.10-6), so opening the screen records no read either.
- A removed item's content stays withheld from members, as the timeline withholds it: recorded by the orchestrating session under the lead's instruction of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me").
