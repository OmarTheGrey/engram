# ADR 0078: The approval queue is read by index, and stays a projection of the events

Status: accepted, 2026-12-29, by the orchestrating session, on its review's condition that both answers it found wrong be mended and what is still shown and what is still slow be stated (all below)
Deciders: drafted by the session building card GV59d2, under the lead's instruction of 2026-12-26 that everything Engram does be as fast as it can be
Supersedes: nothing. ADR 0053 (the queue is a pure projection with no table and no event field of its own) stands: what changes is which events the projection is given.

## Context

Card E2.19 made the queue a function of the log: `approvalQueue(policy, events, at)`. Every caller gave it every event. `Plane.approvals` read the log whole once, and then four times more for each request its reader might decide: who confirmed the item, who wrote it (twice) and whether its version was already refused or expired. With twelve such requests a list was 49 readings of the log. An agent's `memory_promote` asks the list in its plan and again when it carries the plan out, and the promotion itself read the log four times: 102 readings. At 10,000 items and 100,000 events that was close to a minute.

## Decision

1. **A request is read from its item's events, and from the promotions that came from it.** A request opens by an event of its own item. It closes by one, or by an allowed promotion of an item whose lineage starts at it (ADR 0053, decision 3). The first come by the events' item index. No index finds the second, so the log's promotions are looked through by the database, from the first request on the item to the end of the log, and only when there is a request (`packages/core/src/plane/request-events.ts`). A list is its items' queues in the order each request opened. Of an item that has since left the scopes asked about, only the events of its time there are read, and, where it left with its request open under the same version number, those after it up to the one that closed the request, wherever that happened: its state is the reader's to know, and nothing after it. `approvalQueue` is unchanged in what it decides.
2. **The items with a request in a scope are found inside the database**, by an event's columns and one substring of its body. No event is parsed for a request that is not returned.
3. **What a list decides, it decides on one reading.** The evidence of a promotion is an object that lives for one decision, or for one list or plan with nothing written in between (`evidence.ts`). It is never kept on a handle. Under the log's lock, before it commits, a promotion asks again for the item's requests and whether the item changed.
4. **A batch act is given the plan its own route just made**, in the same turn. Each request is still decided by `Plane.promote` or `Plane.refuse` as it stands then.
5. **One item's requests and one item's timeline can be asked for alone** (`item_id` on `POST /approvals` and `POST /events`). An agent's plan names one item and asks about that one.

## What cannot be stale, and why

Nothing is remembered between two calls. What another process writes, refuses or keys is seen by the next statement.

## What a reader can learn from its time

A request the reader may not be told of adds no statement, row, parsed body or round trip to a list, nor to an approval, a refusal or a timeline that names its item: one in another scope, one above its clearance or withheld, another person's question or held answer, and what became of an item after it left the reader's scopes (`packages/core/test/property/hidden-requests.test.ts`). Before, an approval of an item out of reach read the log four times where an id never held read it none.

What remains, as the review of this decision put it:

- **A hidden promotion that names a request's item as its source** adds one row and one body to the list of whoever may see the request, since it closes the request (ADR 0053). Whoever makes such a promotion need not see the item: that is an older flaw, card GV73's.
- **Who confirmed an item is asked of every write of its scope**, once for a decision or a list, since an item confirms by what it once said even after it was rewritten. So the number of items above a reader's clearance in a scope shows in the time of any promotion a member of it tries there, whether or not they may decide it, and of a list with a request they may decide. It did before, four times over. The next change removes it.
- ADR 0076's: under shredding, an item its owner withholds by a facet is told only by opening it; and the database's own visits to rows it does not return.

What a person withholds beside the item asked about adds nothing: which facets they keep back is told in a width that does not change, and an act on one item reads one row about it (`packages/core/src/plane/withheld.ts` itemLookup). Answers that show many items still read a row for each withhold of an owner, as they did.

A stored body is asked for a field only through `packages/core/src/db/stored-json.ts`, so no text a person may write fails a statement of the queue. What such a field chooses, JavaScript judges on the true row.

## What is still slow

Three questions are answered by the database going over events, and at a million events they take seconds. Measured by the review, on a PC in use:

| question | when | SQLite | Postgres |
|---|---|---|---|
| the requests of a scope | a list; and a sweep of expiries, under the log's lock | 2.2 s | 1.5 s |
| the promotions since an item's first request | every act on it, and again inside its commit | 1.0 s | 0.54 s |
| the writes of a scope | a promotion, and a list with a request its reader may decide | with the scope | with the scope |

At 100,000 events each is about a tenth of that. The next change, a migration, indexes all three.

## The plan and the act

An agent's act is two calls. The first shows a plan and returns a token; the second makes the plan again and is refused if it differs. Both looks stay. What went is a second look inside one call: `memory_approve` asked the list once to see whether the item was a held answer and once more to word the plan, with nothing between them. A change between plan and act is caught twice still: by the plan made again, and by the version the token binds, which the plane checks under the log's lock (`engram/approval/stale`).

## Alternatives considered

- **An index of the events that open a request, and a table of what items once said.** They take the three remaining scans away and need a migration. They are the next step, a change of their own, held to this one by test.
- **A table of requests with their state.** It would answer a list without reading events, and would have to be kept right at every closing event, by policy as well as by log, since a policy change moves the expiry of requests still open (ADR 0053).
- **Keep the queue in memory and bring it forward.** Every process would begin with a whole reading, and each step would read events its reader may not be told of.

## Consequences

- The counted budgets are in `packages/core/test/unit/plane/approval-work.test.ts`. The code before is frozen in `packages/core/test/helpers/approvals-before`, and `packages/core/test/property/approval-reads.test.ts` compares every answer and every event with it; `request-events.test.ts` holds what is read to the queue of every event, and `approval-evidence.test.ts` the evidence to scans.
- A list still grows with the requests it returns, closed ones included, since it returns them all.
- Changing a decision here needs a new ADR that supersedes this one and a `decision` log entry.

## Sources

- `docs/tasks/GV59.md`, part d; ADRs 0026, 0049, 0053 and 0076; cards E2.5, E2.19, TW24, GV3 and GV68
- `docs/log/2026-12-2*-gv59d2-*.md`
