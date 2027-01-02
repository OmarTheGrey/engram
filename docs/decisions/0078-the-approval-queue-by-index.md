# ADR 0078: The approval queue is read by index, and stays a projection of the events

Status: accepted, 2026-12-29, by the orchestrating session, on its review's condition that both answers it found wrong be mended and what is still shown and what is still slow be stated (all below). Its second change, the migration, was allowed by the same session on conditions, each answered under "The migration"; the text says how the queue is read with it
Deciders: drafted by the session building card GV59d2, under the lead's instruction of 2026-12-26 that everything Engram does be as fast as it can be
Supersedes: nothing. ADR 0053 (the queue is a pure projection with no table and no event field of its own) stands: what changes is which events the projection is given.

## Context

Card E2.19 made the queue a function of the log: `approvalQueue(policy, events, at)`. Every caller gave it every event. `Plane.approvals` read the log whole once, and then four times more for each request its reader might decide: who confirmed the item, who wrote it (twice) and whether its version was already refused or expired. With twelve such requests a list was 49 readings of the log. An agent's `memory_promote` asks the list in its plan and again when it carries the plan out, and the promotion itself read the log four times: 102 readings. At 10,000 items and 100,000 events that was close to a minute.

## Decision

1. **A request is read from its item's events, and from the promotions that came from it.** A request opens by an event of its own item. It closes by one, or by an allowed promotion of an item whose lineage starts at it (ADR 0053, decision 3). The first come by the events' item index. The second come by a table of where they stand (decision 2), and only when there is a request (`packages/core/src/plane/request-events.ts`). A list is its items' queues in the order each request opened. Of an item that has since left the scopes asked about, only the events of its time there are read, and, where it left with its request open under the same version number, those after it up to the one that closed the request, wherever that happened: its state is the reader's to know, and nothing after it. `approvalQueue` is unchanged in what it decides.
2. **Where the queue's events stand is kept in a small table**, `approval_events` (`packages/core/src/plane/approval-events.ts`): for an event that can open a request, the scope the request lies in; for an allowed promotion, the item its own came from. A row is a function of its event and holds nothing an erasure takes from it. It only chooses an event: the queue judges the event itself.
3. **What a list decides, it decides on one reading.** The evidence of a promotion is an object that lives for one decision, or for one list or plan with nothing written in between (`evidence.ts`). It is never kept on a handle. Under the log's lock, before it commits, a promotion asks again for the item's requests and whether the item changed.
4. **Confirmations count what an item once said**, as they always did, even after it was rewritten or moved. `former_contents` keeps a digest of what an item said before, a row only when its words or its scope change, and proposes which items to look at. The events say what was written.
5. **A batch act is given the plan its own route just made**, in the same turn. Each request is still decided by `Plane.promote` or `Plane.refuse` as it stands then.
6. **One item's requests and one item's timeline can be asked for alone** (`item_id` on `POST /approvals` and `POST /events`). An agent's plan names one item and asks about that one.

## What cannot be stale, and why

Nothing is remembered between two calls. What another process writes, refuses or keys is seen by the next statement.

The tables say what they are complete to: `projection_head.approvals` holds the id of the last event whose rows, and those of every event before it, are made. An append moves it on, in the write of the head it makes anyway, only when it stood at the event before. An answer reads it beside the log's last event, and uses the tables only when the two are one. So an event put in the log by anything that does not know the tables is in the very next answer, which is then made as before them, and no later append hides it: the mark stays where it was until the fill has gone over what is missing. It is an id and not a place, since a log cut back and written again holds other events at the same places.

## What a reader can learn from its time

A request the reader may not be told of adds no statement, row, parsed body or round trip to a list, nor to an approval, a refusal or a timeline that names its item: one in another scope, one above its clearance or withheld, another person's question or held answer, and what became of an item after it left the reader's scopes (`packages/core/test/property/hidden-requests.test.ts`). Before, an approval of an item out of reach read the log four times where an id never held read it none.

What remains, as the review of this decision put it:

- **A hidden promotion that names a request's item as its source** adds one row and one body to the list of whoever may see the request, since it closes the request (ADR 0053). Whoever makes such a promotion need not see the item: that is an older flaw, card GV73's.
- ADR 0076's: under shredding, an item its owner withholds by a facet is told only by opening it; and the database's own visits to rows it does not return.

What a person withholds beside the item asked about adds nothing: which facets they keep back is told in a width that does not change, and an act on one item reads one row about it (`packages/core/src/plane/withheld.ts` itemLookup). Answers that show many items still read a row for each withhold of an owner, as they did.

A stored body is asked for a field only through `packages/core/src/db/stored-json.ts`, so no text a person may write fails a statement of the queue. What such a field chooses, JavaScript judges on the true row.

## The migration

- **What the tables hold.** `approval_events`: a row for each event that can open a request and for each allowed promotion, with its kind, the scope or the source item it is found by, its seq and its item's id. `former_contents`: a row for each version of an item that was replaced by other words or moved, and for each content that a digest index cannot answer for (sealed, or holding a byte order mark), with its seq, its item's id, the scope it lay in, a keyed digest of the words, and whether they were sealed. No word of an item is in either.
- **Both are derived.** The events are the record. `engram log rebuild` empties both and makes them again, and nothing else depends on them.
- **An erasure and a shred.** An erasure deletes every row of `former_contents` of the items it erases, in its own transaction. `approval_events` keeps its rows, because all it holds stays in the erased item's events, which keep its id, its scope and its status. Under shredding the report of an offboarding also deletes the digests of what was sealed in that person's scope, so none is left to guess a destroyed word against. An erasure during the fill is respected: the fill passes over what was erased. Where the store failed and the offboarding kept an item, it keeps the person's data key too, and so the digests: what was said still opens, and the log still counts it. They go with the key, when a later report says it is shredded. An older Engram that erases while it holds the log open leaves the item's digests until the fill reaches its event, which is when the next command or server goes over the log; no answer reads them meanwhile.
- **An older Engram.** It refuses a log that has this migration, and names it, as it does for any it does not know. To go back, drop the three tables, the column `approvals` of `projection_head` and the migration's row: no event, item or grant is in them. A process of an older Engram that already had the log open when it was migrated goes on appending and makes no rows. It leaves the mark behind, so its events are counted from the next answer on, by the way before the tables, and a server or the next command goes over them in the log's order until the mark is at the log's end again.
- **It makes the two tables empty**, adds the mark's column, and notes the log's last event, in a tenth of a second whatever the log's length. No one waits for the rest.
- **The fill goes over the events that name an item**, by the items' index, so a long log's reads are not visited (`packages/core/src/plane/approval-fill.ts`). A page is a transaction of its own that notes how far it got: it can stop anywhere and go on at the next open. A server does a page of 100 events every 40 ms beside its requests; a command does about 150 ms of it as it opens the log, and so does each other short open: pi, the hook, `engram mcp` over stdio. A fill that fails, on a full disk or an event no reader takes, fails no open.
- **While the tables are behind the log every answer is made as before them**, never part one way and part the other: the queue asks before an answer and again after it, and reads the answer again from the events when another process emptied the tables between its statements, even if they are full again: every rebuild moves the projection's generation, and a new digest key is another. That older way, three passes of the database over events, stays in the code and is what the tables are held to by test. A log restored from a backup brings its tables and their mark with it; where the mark is no event of the log, or the projection was made again from a snapshot, the tables are emptied and filled from the first event.
- **The rows are made in JavaScript**, from the event as appended, so no text a person may write can fail one on either backend, and any program can still read a log. An index over an expression was the first design. Postgres could build one without holding writers up, outside a transaction; SQLite cannot, and took 13 s at a million events with every writer waiting. It could not have held a body nested deeper than SQLite reads.
- **The digests** of what an item once said are under the log's digest key, with a tag of their own, and null where a handle can open neither key nor content. A null row is always looked at.
- **When else rows might go, and do not.** What an item once said stays at an eviction and at a move, because the rule would count it again after a restore, and still counts what an item said where it was. An evicted item is passed over by its status, asked of the projection each time.
- **A missing row** is found by `engram log verify --projection`, which compares both tables with a replay and each digest with the content it is of.
- **The cost to a write.** A write that opens no request and changes no words runs no statement on either. A held write, an ask or a promotion runs one insert, and a rewrite one, which Postgres sends with the next statement that needs an answer: no round trip. On SQLite with full durability a rewrite takes 0.19 ms more, 3.9 per cent of its median, for the digest of what it replaces; a held write 0.06 ms; a new item nothing that paired differences show. The mark is one more value in the head's read and write: 0.001 ms on SQLite, 0.005 on Postgres, and no statement of its own. A handle looks once whether the tables are there, when it first writes to one; a guard asks nothing more than before.
- **The number** of the migration is written in `packages/core/src/db/migrate.ts` alone.

Measured on a PC in use, at a million events and 100,000 items, so not a result:

| | SQLite | Postgres |
|---|---|---|
| the migration | 0.1 s | under 0.1 s |
| the whole fill, done at once | 3.5 s | 5.5 s |
| a server's page, median and 99th in a hundred | 5.5 and 10 ms | 8.6 and 16 ms |
| a command's part | 155 ms | 174 ms |
| 2,500 requests of two scopes, before and with the tables | 2,108 and 111 ms | 1,094 and 218 ms |
| one old request's item, before and with | 966 and 0.1 ms | 317 and 2.0 ms |

The first time of each of the last two rows is what a sweep of expiries, and every act on an old request, held the log's lock for.

## The plan and the act

An agent's act is two calls. The first shows a plan and returns a token; the second makes the plan again and is refused if it differs. Both looks stay. What went is a second look inside one call: `memory_approve` asked the list once to see whether the item was a held answer and once more to word the plan, with nothing between them. A change between plan and act is caught twice still: by the plan made again, and by the version the token binds, which the plane checks under the log's lock (`engram/approval/stale`).

## Alternatives considered

- **No migration.** A list is then a pass of the database over the log, a request's promotions another, and who confirmed an item every write of its scope, whose hidden items then show in the time. This was the card's first change, and is still what answers until the tables are whole.
- **Database indexes over the events' bodies.** Nothing to keep or to fill by hand, and see "The migration" for why not.
- **A digest for every write.** Simpler to state, and a row for every write of every log, for a question about rewritten items alone.
- **A table of requests with their state.** It would answer a list without reading events, and would have to be kept right at every closing event, by policy as well as by log, since a policy change moves the expiry of requests still open (ADR 0053).
- **Keep the queue in memory and bring it forward.** Every process would begin with a whole reading, and each step would read events its reader may not be told of.

## Consequences

- The counted budgets are in `packages/core/test/unit/plane/approval-work.test.ts`: every call costs the same at ten times the log, and at ten times its own scope. The tables, their fill and what may not fail either are held by `packages/core/test/unit/plane/approval-tables.test.ts`, and that no one waits by `packages/server/test/approval-fill.test.ts`. The code before is frozen in `packages/core/test/helpers/approvals-before`, and `packages/core/test/property/approval-reads.test.ts` compares every answer and every event with it; `request-events.test.ts` holds what is read to the queue of every event, and `approval-evidence.test.ts` the evidence to scans.
- A list still grows with the requests it returns, closed ones included, since it returns them all.
- Changing a decision here needs a new ADR that supersedes this one and a `decision` log entry.

## Sources

- `docs/tasks/GV59.md`, part d; ADRs 0026, 0049, 0053 and 0076; cards E2.5, E2.19, TW24, GV3 and GV68
- `docs/log/2026-12-2*-gv59d2-*.md`

## Amendment, 2027-01-02 (card GV73): another item that names a request's is not read

A request is closed by its own item's events alone (ADR 0053's amendment of this day). So a list, and every decision, reads the items' own events and, where a promotion made a new version of one, that promotion, which is the event before the item's retirement: one statement by its place, run only when there is such a retirement. Nothing else that names the item is read, so the first point under "What remains" is gone, and so is the way that looked through the log's promotions while the tables are being filled. The rows of kind `from` are still made, because `engram log verify --projection` compares the table with a replay, and nothing reads them; a migration that touches the table should drop them.

Who wrote an item or what it came from is asked for the acting person alone, in one statement that walks the lineage in the database and returns only their own writes. What a lineage names then costs a promoter the same whether it is held, hidden or unknown.
