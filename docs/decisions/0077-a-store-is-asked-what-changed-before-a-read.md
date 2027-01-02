# ADR 0077: A store is asked what changed before a read

Status: accepted, card GV59d3, 2026-12-29, after one independent review of d310a71bd. The orchestrating session decided the table, the two stamps and their bounds on 2026-12-28 and 2026-12-29, and accepted it with the review's amendments.
Deciders: drafted by the session building card GV59d3, under card GV59's rules; accepted by the orchestrating session under delegation
Supersedes: nothing. It keeps decision D8 (a read adopts the store's own memories first) and adds two optional methods to the contract of ADR 0013.

## Context

A read over a store first adopts what the store holds, so that a memory written outside the plane is judged before anyone reads it. That listed the whole store before every read: each file opened, read and parsed. A read with text then did it all again, for the store's own search. In the speed baseline (card GV59b, Windows, 10,000 files) `POST /read` took 22.0 seconds and the background adoption 9.8 seconds of every 60.

## For an operator

In a store of more than 1,000 files, a file changed by a program that hides the change from the system can go unnoticed for up to ten minutes by a server and up to a day by commands run one at a time; until then Engram goes on giving what it last approved, and `engram read --full-check` misses nothing.

## Decision

1. **A store may say what changed.** `Adapter.survey` names each unit the store would read (a file) with a stamp, and reads the units asked for. `Adapter.matches` is its search rule over one content. Both are optional and alike for every store; core has no branch for any. A store that offers neither is listed whole, as before.
2. **Up to 1,000 files, the stamp is a digest of the file's bytes.** Every file is opened and read before every read, and only what differs is parsed and judged. It misses nothing, on any file system. The MCP memory server's one file is always told so. A store of more than 32 MB in all is not.
3. **Beyond, the stamp is what the system says of the file**: size, modification time, change time, file id, volume, mode and link count. It is believed only when the change is at least two seconds old when the bytes are read, the file is the same after, and the file system keeps a fine change time by this machine's own clock. On Linux that is told by the file system's type. Windows gives none to a program without a native module, so the time itself tells: one that falls on a whole 10 milliseconds, the finest step FAT and exFAT keep, is not believed, nor is a missing one, nor a network drive's. None of 20,035 files on NTFS here had such a time; one that has by chance is read each time. This was not tried on a FAT or exFAT volume. macOS and anything not recognised are read every time.
4. **What is remembered** is a mark for each unit, in `store_marks`: its stamp, the ids of its records, and whether adoption leaves each alone and the plane holds the same words. The store, each file name and every stamp are kept as keyed digests under the log's digest key, under shredding too; no name, path, content or plain digest is. A unit that holds a record under an erased id is remembered with neither stamp nor ids, so it is read every time. A mark is ended by an event that names one of its records after it was made, by another stamp, by a rebuild, and by any damage. In doubt, the unit is read, with every other that holds the same id. A pass saves only over the marks it loaded; over another pass's save it adds only what it learned of units that save left alone, so nothing older replaces anything newer and a long check is not lost to a quick read.
5. **Events do not change.** What is read goes through the adoption's own steps in the store's order. `store-pass.test.ts` holds events, reports and answers to the adoption as it was, frozen beside the test.
6. **One pass serves both.** The adoption hands the store as it found it to the read that follows, whose text is matched over the plane's own copy of what agrees and over the store's record of what does not.
7. **The opener alone asks for stamps.** A benchmark, a registered condition, the runner, `engram mcp --tools c7` and a plane built by a caller list the store whole. So does a server under `--noninterference`. `ENGRAM_STORE_STAMPS=off` believes no stamp.

## Why 1,000

Reading and hashing every file, sixteen at once, against asking the system about each; milliseconds, median of 8 or 20 warm rounds, on the baseline's machine with other work running:

| Files | Read and hash | Ask the system |
|---|---|---|
| 100 | 16 | 2 |
| 1,000 | 169 to 239 | 16 |
| 1,500 | 419 | not taken |
| 2,000 | 492 | not taken |
| 10,000 | 1,929 | 185 |

The rule was 0.3 seconds. Eight worker threads bring 10,000 files to about 1.2 seconds, still four times over. These files were in the system's cache.

With the files' data out of the system's cache, and their folder records perhaps still in it, 1,000 files took 289 milliseconds (the slowest of five, 306) and 10,000 took 3.7 seconds. After a restart it may be more; that was not measured.

## What the system's stamp does not show

Made on this machine's NTFS, each an edit that keeps the file's size:

| Edit | Shown? |
|---|---|
| An ordinary write, its modification time put back or not | yes |
| A file renamed over it, swapped, or deleted and put back | yes |
| A write by a program that still holds the file open | yes, in the one form tried |
| Every time put back by `SetFileInformationByHandle` | **no** |
| A write through a memory map | **no**, not even 75 seconds after the map was closed |
| A write through a handle on which time updates were switched off | **no** |

On Linux, by reasoning alone: no ordinary call sets a change time, and a write through a memory map to a page already changed and not yet written out may not move it.

In each, a read goes on giving what the plane approved before. No unjudged word is given, since a read returns the plane's copy and never the file's. What is late is a correction or a removal.

## How late, at most

- **A server or an MCP process:** ten minutes, and the time of one pass. Its background passes read again each part of the store last read longer ago than that.
- **A one-shot command, a pi session:** a day of clock time or 256 of them, whichever comes first. Each reads again the part read longest ago, at least 64 files; the first to come 24 hours after some part was last read reads the whole store, and says so on stderr before it starts. Between commands nothing runs, so nothing is found, and nothing is read either.
- **A clock:** what was read at a time still to come, by a clock since put right, counts as read longest ago. It starves nothing and postpones nothing.
- **At once:** `engram read --full-check`; `full_check` on `POST /read`, `POST /read/{itemId}`, `memory_read` and `memory_get`; **Check every file** on the console's Workspace; `/engram-full-check` in pi. `engram doctor` reads every file whatever is remembered.

An edit found so is adopted like any other and counted, and doctor says how many there were.

## Erasure

An offboarding deletes every mark of every store, where it redacts and again where it reports; the next read checks the store whole. It leaves one row, a count of erasures. A pass reads the count before it looks at the store, and saves nothing when it has moved, under the lock the erasure deletes under: so a pass that had read an erased person's records before the erasure cannot keep their ids after it. The review found that it could, when the log held no mark for it to save over. A copy another process holds in memory is dropped at its next pass; until then it holds record ids, stamps and the names of the files in the folder, no content. **A receipt's proof is not weakened.** Under redaction `engram verify-receipt` answers valid for a SQLite log only while its file holds no byte left over from an earlier write and its write-ahead log is empty: any such byte could be the erased one, so the check `bytes` then says `unchecked`, exit 3, and names `engram erase --reclaim`. New rows of marks would leave such bytes, so two things are done. A reclaim makes the marks again after the receipt and before it compacts the file, adopting and recording nothing; a later save over an unchanged store writes one row, always as wide, in its place. And while an erasure's report is the log's last event, a server's background pass writes nothing at all and keeps what it learns in memory. With both, over stores of 2 to 40 adopted files, the check answered after the erasure and after each read as it did on the code before this card. It differs in one case: more than a leaf page of marks, some thirty files, that the log never adopted, beside a log small enough to have been clean.

That check was never clean for a log of any size: compacting leaves a few stray bytes in every table larger than one page, 300 ordinary rows as much as these. That is older than this card, and is logged as a finding.

An edit no stamp showed cannot bring an erased person's words back: with the marks gone the file is read, and judged as any record under an erased id is.

## What a reader can tell

Over an unchanged folder, a reader who may not see the store's scope costs the log the same statements and rows, and no record read, whatever the scope holds. The time still tells roughly how many files there are, as before.

It also tells, more sharply than before, that files changed since the last read. A changed file always cost the next reader its adoption; it now stands out, since the unchanged ones no longer cost a read each. And the next read after an offboarding or a rebuild is slow, whoever makes it, since every mark is gone: that tells that one of them happened, not of whom. Both are accepted, but not under `--noninterference`, where the store is listed whole before every read.

A guard runs no adoption. One that finds its candidates by the store's own search (`--retrieval store`) does look at the store, as a pi session's reads do, and keeps marks of its own; one by the text index, the default, touches neither.

## Measured

The baseline's middle world, 10,035 files, 433 of them in the reader's own scope and all already adopted, on Windows. The two builds in turn on 2026-12-29, the machine 8 to 42 per cent busy with other work; milliseconds. Before is one call each, but for the command's two; after is the median of nine, but for the command's seven.

| Call | Before | After |
|---|---|---|
| `POST /read` with text | 28,483 | 152 |
| `POST /read` with none | 14,700 | 166 |
| `POST /read/{itemId}` | 13,119 | 132 |
| `POST /scopes` | 12,337 | 192 |
| Background adoption | 10,694 | 133 |
| `engram read`, a whole process | 23,107 | 2,335, of which 2,035 is the command's own start |

A first pass with nothing remembered took 2.7 to 5.2 seconds, once 19 from a cold disk on a busy machine; `engram read --full-check` took 5.5, and 15 to 18 cold. After the review's fixes, on card GV59c's built form and at 50 per cent load, the routes were as in the table and `engram read` took 0.8 seconds, over its budget of half a second. The budget of 100 milliseconds for a warm route is not met at this size: one system call for each file stops it. About 150 milliseconds is accepted, with no standing worker threads. At 100,000 files it would be about ten times as much, an estimate.

Once in ten minutes a server reads its store whole, and nothing else is answered for up to 51 milliseconds at a time meanwhile, most of it in `Plane.read` itself. That is accepted too; splitting `Plane.read` is another slice's.

## Alternatives

- **Stamps at every size.** They miss what the table shows, and up to 1,000 files there is no need to.
- **Watching the folder.** Events can be lost or late, and a read just after an edit would race them.
- **A file beside the log.** No migration, and an erasure from another machine could not clear it.

## Consequences

One migration creates one empty table, whatever the log's size. The first adoption after it is a full one, as is the first after an erasure, a rebuild, a moved folder or a rotated digest key.

What stops a read going lower is one system call for each file. It grows with the store, so 100,000 files cost about ten times what 10,000 do. Four standing worker threads would halve it; the file system's own journal, which Node does not reach, would end it.

## Note, 2027-01-02 (card GV54, item 20): a refused record is remembered as refused

A record the gate refused is left alone while its bytes stay, and was counted as unchanged, which reads as "already in the log". A mark now also says by which event the record was refused, by its place in the log. So every adoption reports it in a count of its own (`refused`, and `refused_by_rule`), and names the first fifty by id with file, rule and reason (`refusals`; `refusals_more` says how many are left), reading those fifty events in one statement and no file. The mark keeps the rule's id, and no path or word. The report goes to the store's owner where that reader reads the store's scope, so not to the same person in a role context.

A refusal is of when the record was last judged. Its bytes are not judged again until they change, so it can outlive the policy that made it, and memory may hold an earlier version of the record meanwhile. Every surface says both.

The marks' shape moved from 1 to 2. Marks an older Engram saved are not read: the store is read whole once, and only their count of missed edits is carried over. Where an older process and this one share a log, each finds the other's marks in a shape it does not read, reads the store whole and saves its own over them, and the older one begins its count again. So while the two take turns each turn costs a whole read, and no answer is wrong. Stop the older process.
