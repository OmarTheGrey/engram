# ADR 0080: A page of the events, and their counts, are read by lanes and totals kept beside the log

Status: accepted (card GV59d4, 2026-12-29). Supersedes nothing. It keeps ADR 0027's rule of which events an actor may see and what of each, ADR 0003's log as the only source of truth, ADR 0010's erasure and ADR 0076's rule that a hidden thing adds no work anyone can count. Migration 25.

## Context

The console's first page, its decisions, its event log and the agent's `memory_events` all asked `POST /events`, which parsed every event of the log, read every projected item, kept what the actor may see and sent all of it. The caller then showed fifty rows or added up eight figures. On a log of 100,000 events that was 0.75 s for the answer and as much again for whose act each event was. On a million it was 11 s and 11 s, and 8 GB of memory. The operator's withheld counts read every guard's reason: 0.9 s and 5.7 s.

Most of an actor's timeline is easy to find: the events carry the scopes they name and their actor in indexed columns. Three things are not in any column.

1. A write that moved an item out of a scope names only the scope it went to. Members of the scope it left are shown that it left (card E8.10), and which event that is was known only by following each item from the log's start.
2. A recorded membership change is shown to the person it changed, who is named only inside the event's reason.
3. How many there are. A count over an index is still a visit to each event, and a rule or an hour is only in the body.

## What was tried without a migration

Built and measured first in the same card, on the branch this one stands on:

- The findings, the sources, the disclosures and the lint read the events they are about by the existing indexes. That was enough for them, since each is about a few items.
- For a page, a statement that takes the newest events of each readable scope by its index, with the hidden condition inside it. It finds everything but the moves out and the membership changes. Finding those needs the item's previous scope for every candidate, which is a seek for each event of every scope the actor does not read: the work the page was to avoid.
- For the counts, a grouped count over the same indexes. It visits every event the actor may see and opens its body for the rule: 0.2 to 0.6 s for one actor on 100,000 events, and it grows for ever.

So the page would have been right but for two kinds of event, and the counts would have stayed a walk. Neither may be left out of an audit's timeline.

## Decision

Three small tables, derived from the events and written with them.

- **`timeline_lanes`** holds an event's seq under a name: `out:<scope>` for a move out of it, `not:<scope>` for an event that names it and was not allowed, `of:<actor>` for a membership change made to the actor, `governance` for policy and membership changes. An ordinary allowed write adds none.
- **`timeline_apart`** holds each item an event named a scope for while the item was not in it. A withhold or a clearance is judged where the item is now, so these are the items outside a scope whose events may still have to be taken off its counts.
- **`timeline_totals`** holds how many events there are by scope, operation, decision, rule and actor, and by day. An event that names two scopes has a row under each, and each row says which end it is, so an actor who reads both counts it once.

**What an append does.** An event that names a scope adds its rows in the append's own transaction, by statements that read nothing: on Postgres they go in the exchange that carries the head row, so a write takes no round trip more. The head row, which every append writes in any case, carries how far the tables reach. A read, a guard and a blocked bypass name no scope and add no statement. On SQLite, in paired runs on a log of 100,000 events, a refused write's median rose by 0.06 to 0.12 ms, on 1.8 to 3.1 ms (3 to 5 per cent), and an allowed write's by 0.15 to 0.18 ms, on 4.6 ms, with a store that does no work of its own (1 to 4 per cent). With the files store, at 15 ms a write, no change could be measured. The lead's agent accepted a refused write's share as long as it stays about a tenth of a millisecond.

**An actor's own events** that name no scope, reads and guards most of all, are counted when the tables are filled and now and then after, and otherwise when their maker asks for counts. A long tail is written down; a short one is added up in memory.

**Nobody waits for the tables.** The migration makes them empty and fills nothing. A fill of a million events takes 100 to 160 s, which no server, hook or command may be held for. So it is made in batches, each its own transaction, by whoever has the log open, and each goes on from where any other stopped. A process that keeps the log (`engram serve`, the gateway, the MCP server, a pi session) fills them behind its answers and rests four times as long as it worked, so a million events take it some minutes. A command gives them about 200 ms and goes on with its own work. A hook leaves them. A log less than 20,000 events behind is filled at the open. A mark says when both halves have once been filled whole; a log that begins with the tables has it from its first event.

**A batch ends by its time.** A batch behind the answers looks at the clock every forty-five events at most and ends at about 15 ms, its totals and its commit counted in, so a guard that arrives meanwhile waits no more than about 20 ms, whatever the events cost to go over. Core reads no clock: the timer is the one the workspace injects for the guard (`PlaneDeps.timer`). A handle given none, as a research run's, fills five hundred events a batch and ten batches where time would bound it, the same each time. No answer depends on either. Its commit asks for no sync of its own: on SQLite the connection is at `synchronous = NORMAL` for that one transaction and put back to what it was, on Postgres the transaction sets `synchronous_commit` off for itself. What a batch writes is made from the events, and is lost whole or not at all with its mark, so a power cut costs a batch that is made again. A SQLite log that keeps another journal than a write-ahead log, as on a file system with no shared memory, is left at its own setting, since `NORMAL` may lose more than a batch there. A fill made for an answer syncs as any commit does, since it may run inside the transaction of someone's act. No event is less safe by it: the next append commits as ever, and its sync takes what was committed before it to the disk too. On a busy disk that sync was most of the wait, one in a hundred taking a quarter of a second to two seconds.

**A batch that fails is tried again.** After half a minute, then twice as long after each in a row, up to an hour, and never given up: a full disk or a lost lease ends. Until then `POST /events`, asked for a page or the counts, says `preparing`, and the console says on the page that the totals are still being made and that what it shows is complete and right. A server under `--noninterference` leaves that word out, since it follows the length of the whole log.

**No answer is half of each.** Until that mark is set, and while the tables do not reach the log's end, every answer is made from the events alone: right, and as slow as it was. The mark, the tables and what is counted beside them are read in one snapshot.

**A gap is never papered over.** If the tables do not reach the event before an append (a log just migrated, a write by a process of an older version that has held the log open since before the migration, a rebuild), the append leaves them where they are, so the head stands past the mark, which every answer looks at first, and they are filled from the events alone. The mark is the event's id, not its place: a log whose last events were taken away has others there, and then the tables are emptied first. An asking fills a gap of up to 20,000 events itself, for at most about 200 ms. That is a write made by a read: it appends no event. Where it may not be made, on a log opened read only or by a server that lost its lease, the answer is made the long way, from the whole log, and is the same answer.

**Hidden things.** The condition that an item is withheld or above the actor's clearance is inside the statement that finds the page and inside the one that counts: the totals of the actor's scopes, less one for each event of a hidden item, are added up in the database, and what comes back is what may be told. The statements and the rows returned are the same whether something is hidden or was never there, for a member of the withholding person's own scope too. ADR 0076's exception stands: a facet withheld by the owner of sealed content is told only by opening it.

**What a database does not keep as it is.** A lone surrogate and U+FFFD are one value in SQL, Postgres holds no NUL, and a field of a stored body may only be read through `db/stored-json.ts`. What a page shows is therefore judged on the events themselves, last. A count cannot be, so an asker, a filter or a counted row that holds such a character is answered from the events alone.

**Derived, never evidence.** The chain does not cover the tables, and `log verify`, the audit report, a receipt and the projection's own check never read them. `rebuild` empties them, and `engram log rebuild` fills them again after it. An erasure leaves them as they are: they hold scopes, ids, rules, days and numbers, all of which ADR 0010 leaves in the events, and no word of an item. A rollup (card GV18), which takes a guard's mark out of its reason, moves the guard's number with it, since a count of the events then reads it as a plain read. A sealed segment leaves its events in the log, so nothing moves. `engram erase --reclaim` fills what an older log's tables still lack before it compacts the file, as it does for card GV59d3's marks: filled by the next to open it, they would leave bytes the receipt's check cannot vouch for. The residue scan searches the four tables with the other projections.

**What is answered.** `POST /events` takes a limit, an order, a cursor either way, a filter and `counts`; without them it answers what it did, byte for byte. `memory_events` takes the same. The console asks for counts and pages.

## Alternatives

- **A count kept for each reader.** One row to read, but a grant, a withhold or a membership would have to change it, and a stale one would answer with what was revoked. Rejected: nothing here is kept for a reader.
- **An hour, not a day, in the totals.** The charts draw hours on a young log. An hour's key made about one row for each event on a million events over eight months. The day is kept, and hours are read from the events when all of an actor's lie on two days or fewer.
- **Filling inside the migration.** One transaction over a million events holds the log for minutes and starts again after a stop (card GV68's finding). Rejected.
- **Filling at the open, with a line that says so.** Built first. It was honest and still held a hook or a server for two minutes. Rejected by the lead's agent.
- **Answering from the tables as far as they reach, and from the events after.** It would be fast sooner. An answer made of both is right only if every rule that joins them is, for each kind of answer. Rejected: a fill lasts minutes, once.
- **Counting scoped events when someone asks, as an actor's own are.** An append would cost nothing. An asking would then take longer the more others had written since, whoever they are and whatever is hidden: a clock on others' work. Rejected.
- **An index on scope, operation and seq.** It would find a rare operation sooner and would cost every append, reads included. The totals say which scopes hold any, which is enough.

## Consequences

- A chart of more than 24 days is drawn in whole days. It was drawn in a number of hours that need not end at midnight, under labels that named days.
- The console's event table shows the first 200 and asks for more as they come into view. Time order and the four filters are the server's. Another column's order, a filter by whose act it was, and the End key load the rest first, since any of them over a part would mislead.
- An older version of Engram refuses a log with migration 25, as for every migration.
- With the tables, on 100,000 events and on a million: a page of the newest 200 takes 12 ms and 20 ms, the counts 76 ms and 102 ms, the withheld counts' guards 0.2 ms on both.
- For some minutes after an upgrade a long log's pages are as slow as they were. A log that only commands and hooks ever open is filled by the commands alone, 200 ms at a time: some hundreds of them for a million events.
- While a fill runs, a batch holds the log's lock for 15 ms at the median and 17 ms in nine of ten, on 100,000 events and a busy PC; one in a hundred took 28 to 53 ms, when SQLite moved its write-ahead log into the file, as it does at some commit of any writer.
- An actor's filter over many events of others in a busy scope still walks that scope's index inside the statement: 8 ms on 100,000 events, 1.3 s on a million.

## Sources

`packages/core/src/plane/timeline-table.ts`, `timeline.ts` and `timeline-fill.ts` (what each row is, the answers, and who fills them when); `packages/core/test/property/timeline-tables.test.ts` (every page and count against the whole log, on both backends); `packages/core/test/unit/plane/answer-plans.test.ts` (the plans); ADRs 0003, 0010, 0027, 0038, 0076; cards E8.10, GV18, GV32b, GV68.
