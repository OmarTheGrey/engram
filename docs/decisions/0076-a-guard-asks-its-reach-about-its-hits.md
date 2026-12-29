# ADR 0076: A guard on the text index asks its reach about its hits alone

Status: accepted, 2026-12-28, by the orchestrating session, on its review's condition that findings B1 to B4 be fixed and what is still shown be stated exactly (both below)
Deciders: drafted by the session building card GV59d1, under the lead's instruction of 2026-12-26 that everything Engram does be as fast as it can be
Supersedes: nothing. For a guard on the text index it replaces card GV4's principal snapshot (ADR 0072 decisions 5, 7 and 11; ADR 0073 decision 10), which keeps serving plain reads and guards without the index.

## Context

A guard has to know what its asker may read. Card GV4 kept that, per asker, in a snapshot of the reach: a row for every item the asker may see, dropped by any event that can change what anyone reaches. A write is such an event, whoever writes and wherever.

On the registered workload (one call in ten a write, 240 askers) at 100,000 items this made the snapshot worth little. Of 800 guards 87 in a hundred found theirs dropped and read their reach again: 28 ms on average in the resolve stage, where a guard that kept its snapshot took 0.12 ms. The slowest guards read up to 94,000 rows. At 20 guards a second the serving thread was busy 61 per cent of the time, and the 99th percentile was the queue behind those guards: of 564 ms, 52 were the guard's own.

## Decision

1. **No reach is resolved and nothing is kept.** Under the log's lock the guard asks the text index about the partitions its asker may read, as before, and judges what comes back by each item's own row (`packages/core/src/plane/hits.ts`, `reachByHits`). An item in a scope the asker reads was found because it is in reach, so nothing else needs to be known of the reach but its size.
2. **What the asker may not be told of never leaves the database.** The clearance condition and the withhold condition (an item, a facet or a pause in force, never held against its own owner) are in every statement of the reach and in the index's fetch. The statements are the same text whether anything is withheld or not, and none is added or left out for what is hidden. A statement reads the withholds of the persons it concerns once, not for each item, and says which facets an owner keeps back in one character for each of the nine, so neither an item's cost nor a row's width tells how much else its owner keeps back.
3. **The count of what is out of reach** comes from the projection's running counts by scope and label (`item_counts`), less the withheld items of other people's scopes the asker reads, counted by the database into one number, and the asker's granted items, counted in their own statement.
4. **Items a grant names outside the asker's scopes** are found by the grant index and matched over their content, since the postings of their partitions are of items the asker may not read. The question's words are sought in the stored body first, by a condition no matching item fails, so one that cannot match is not returned. A deadline bounds how many are matched (100 a millisecond left, at least 500), and a guard that leaves some out says so as for the fetch: `complete: false`, cut at `fetch`.
5. **Only what the guard returns is read whole**, and in the same statement the columns of the ids those items' lineages name, a row only for one the asker may be shown. A lineage of nothing, of a hidden id and of an id never held cost the same. The filter and the rank read an item's columns, and its confidence taken from the stored body by the database as the text it holds.
6. **On Postgres** the guard sends every read it can state in advance with the transaction's begin, for any asker and after any write, not only for one whose snapshot is held: three round trips.
7. **No statement reads stored text as JSON itself.** Postgres fails a statement that takes a path of a body holding a lone surrogate or U+0000 anywhere in it, SQLite one nested deeper than a thousand levels, and the plane accepts both, so one item would have stopped every guard that met it. A field of a body is read through `db/stored-json.ts` alone, whose results on Postgres are compared with fixed values only. Nor does a statement decide an id: a database keeps a lone surrogate as U+FFFD, so two principals may be one to it, and whose an item is, and whom it is granted, is judged last by the record.
8. **An erasure lets go of cached pages.** SQLite's connections may now hold 64 MiB of pages each, an erased item's among them until the connection is next used, so an offboarding has every connection of its process release them (`db/held-pages.ts`).

## What cannot be stale, and why

Nothing is remembered between two guards, so a revoked grant, a lifted or set withhold, an erasure, a move, a policy change and a grant's expiry are each seen by the next guard on any handle or process: it reads them in the transaction that records its answer. The one thing kept is a guess of which partitions the asker's scopes hold, used only to send a statement early; the statement itself decides (card GV21).

## What an asker can learn from its time

A hidden item, whether out of reach, above the asker's clearance, withheld or paused, adds no statement, row, body or round trip to a guard with no audience. `packages/core/test/property/hidden-work.test.ts` holds this over pairs of logs that differ in hidden things alone, on both backends, under redaction and shredding. Two channels card GV4 stated are closed for these guards: whether anything was written since the asker's last question, and whether the log, or a person who granted the asker an item, holds any withhold.

Two exceptions remain, and one kind of work that no count shows:

- **Sealed content and a facet (`erasure.mode: shred` only).** No statement can read a sealed item's facet, so an item a facet withhold covers is returned, opened and dropped: a row, a body and its key's lookup each. This is shown to a member of the withholding person's own scope and to anyone granted such an item, and to nobody else. Closing it needs the facet beside the sealed body, in the clear, which is a migration and a disclosure of its own.
- **A class, status and label that only withheld items hold.** The guard first lists the partitions of the scopes its asker reads, a row each. If every item of one is withheld from the asker, that is a row more, shown to a member of that person's scope. It tells that some item of that kind exists there, not how many.
- **The database's own work.** For a member of the scope of a person who withholds a facet or is paused, the count visits that person's items there, an index match that is withheld is visited and left out, and each withhold of theirs is read once a statement, at most 256. No row of them is returned, but the time grows with them. For a person whose scope the asker is no member of, and for the asker's own withholds, there is no such visit.

A guard that names an audience judges withholds in the plane as a plain read does, and shows what card GV8 states for one.

## One answer changed

`filtered`, the number of items matched and refused, moved with withheld items in the guard before: when an asker's dead matches ran past the fetch's limit, a withheld item took one of their places. A withheld item is now never counted. Every other byte of the answer, the explanation and the event is what it was.

## Alternatives considered

- **Bring the snapshot forward by the events since (card GV51's carry).** Built and off by default: it reads every event since the last guard, hidden ones included, so its time tells how much others wrote.
- **Drop only the snapshots of askers an event can touch.** Fewer misses, but a miss still reads the whole reach (33 ms on average, over 100 for a wide asker), a write to a busy team still drops all its members, and each of the kinds of event needs its own proof of whom it touches.
- **Keep the snapshot of the granted items alone.** It would save about 5 microseconds a granted item, and bring back everything a cache has to prove.
- **Find granted items by their postings, one seek an item and word.** Slower on SQLite than reading the item: 1.7 ms against 0.5 at 100 items, 48 against 5 at 1,000.
- **An index holding what liveness and order are judged by, so that a match's row is not visited.** On a copy of the 100,000-item log it took the fetch's 99th percentile from 31 to 19 ms and left its mean as it was, for 11 MB and a migration. Worth proposing with the confidence as a column, which it still had to visit the row for; not needed for this decision.

## Consequences

- Rows a guard do not grow with what its asker reaches: 39 at 1,000, 10,000 and 100,000 items alike, where the guard before returned 1,050, 10,050 and 100,050 after a write.
- What still grows faster than the answer: the matches, a row each up to the fetch's limit of 1,000, since each is ranked; and the items granted to the asker outside its scopes, each visited by the database, and a row and a body for each that may match.
- Many grants are the slow case. On SQLite, against the guard before on a repeated question with nothing written between (its best case), the median was: 1,000 granted items, 7.5 ms against 6.4; 1,000 that all match, 21 against 12; 10,000, 58 against 56, or 39 within a deadline of 50 ms, which cuts it and says so. A posting for each grant's holder would make these cost what they match. It needs a migration and is not worth one until someone is granted some thousands of items.
- On Postgres a repeated guard with nothing written between is about 5 ms slower than with a snapshot (16.5 against 11.0 ms served, 10,000 items). Its statements carry every condition, and Postgres plans each anew at each call, since none is prepared under a name (ADR 0024, for poolers). With plans kept the same reads take 1.7 ms of 8.6, and card GV59d5 keeps them (ADR 0024's amendment of 2026-12-29). Under one write in ten calls the two are level at 10,000 items, and this guard takes half the time at 100,000.
- The time still grows with the partitions an asker may read, as before: the fetch seeks a posting for each partition and word.
- The server's snapshot counts (`POST /guard/stats`, the console's Snapshot hit rate) count plain reads only, and stay empty on a server nobody reads from. The resolve stage of a guard's timings is now the wait for the lock and the count, and on Postgres the exchange that carries every read sent ahead; the granted items are read in the fetch stage.
- `packages/core/test/property/guard-hits.test.ts` holds the guard to the one before, frozen in `packages/core/test/helpers/guard-before`, over random logs on both backends; `guard-hits-work.test.ts` holds the counts.
- A connection of another process keeps the pages it had read before an erasure until it is next used or closed, as any SQLite connection does, with up to 64 MiB of them where it was 2.
- Changing a decision here needs a new ADR that supersedes this one and a `decision` log entry.

## Sources

- `docs/tasks/GV59.md`, part d; cards GV3, GV4, GV5, GV8, GV21, GV51 and GV67
- `docs/log/2026-12-28-gv59d1-*.md`
