# ADR 0079: An id is whole characters, and content is nested no deeper than its readers go

Status: accepted, 2026-12-29, by the orchestrating session, with three conditions met below (an erasure and an export of a person an older log names; ordinary ids outside the basic plane; one store record refused alone); the lead may overturn it
Deciders: drafted by the session building card GV72, under the lead's instruction of 2026-12-25 that everything be fully functional
Supersedes: nothing. It adds a rule to the write gate (ADR 0021), to the actor every call names (ADR 0042) and to adoption (ADR 0013), and closes what ADR 0076's decision 7 left open.

## Context

The plane took any text anywhere. A database does not. Postgres holds no text with U+0000, and fails a whole statement that reads JSON with U+0000 or half of a surrogate pair in it. SQLite's JSON reader stops at a thousand levels, its driver ends a text at U+0000 on the way back, and either driver writes half of a pair as U+FFFD. Card GV59d1 closed the guard and the reads. What was left, each reproduced by a test that failed before this card:

- **One record in a store stopped its scope for everyone.** An owner with U+0000 failed the transaction that adopts the scope, on Postgres, and every read adopts first. Whoever can write a file in the folder could do it.
- **An upgrade failed for good.** Four older migrations read whole stored bodies in SQL. One such body and the log could be opened by no newer version.
- **A log no longer verified.** The chain's check holds each event's columns against its body. An event by an actor whose id a column keeps differently failed it, and with it every erasure receipt of that log, whoever asked. A caller who names itself (the waiver of ADR 0042) could do it.
- **Two principals were one.** By a column, `person:a` with half of a pair is `person:a` with U+FFFD, and on SQLite `person:a`, U+0000, `b` reads as `person:a`, who is anyone: that person could have the other's read explained.
- **An ordinary person was refused.** A person whose id holds an emoji or a rare Han character: the prefixes a grant may name them by were cut inside the character, and Postgres failed every read of theirs once anyone had withheld anything, and every guard that named them in an audience.

## Decision

1. **An id is whole characters, without U+0000 and without U+FFFD.** This holds for whoever acts, each scope they are a member of, an item's owner and author, a grant's holder, the successor of a role, the asker a mark names, and a token's issuer and subject. U+FFFD is refused because it is what a lost character leaves behind: an id that holds it may be two ids made one before it reached the plane, and it is the look-alike of every id an older log holds with half of a pair. A record's place in its store is no id of anyone: it needs only to be text a column holds, so a file whose name has U+FFFD in it is a record like another.
2. **Content, references, notes and reasons keep any character.** They are kept as JSON, which holds each as an escape. To refuse a memory for an odd character would lose it.
3. **Content is nested at most 64 levels deep**, counted without recursion before the schema is asked, whose own check runs out of stack near 1,500. A served request nested past 1,000 levels is refused as malformed (400).
4. **One rule, `engram/write/text`.** A write, a check, an adoption, a grant change and a promotion that makes a new item are each one deny event, whose reason names the field and what is wrong and never repeats the text. A call whose own actor is so named is refused before the log is touched, as every malformed actor is (decision D6: no event could name it faithfully). A key file and a subjects file refuse at load. An id that no record could have gets the answer of an unknown one.
5. **A store's record is refused alone and once.** The scope's other records are adopted. Its content is hashed at any depth, so the refusal is recognised at the next read and not repeated.
6. **What an older log holds stays.** It is read, explained, exported, erased and upgraded. A version of an item may keep the text the version before it has, in the same field and the same scope, when its writer may read that item. Nothing carries it further: not a new id, a copy, a promotion into another scope, another field or a grant. A grant so named is taken off by its owner.
7. **A person an older log names so may still leave.** Their export and their offboarding take the id where an event of the log is by it, or carries an item it owns, wrote or was granted, and no other call does. An id quoted in a content, a reference or a note is nobody's. Whose each record is, is told by the record, never by a column, so the look-alike keeps everything. Such a person never had a scope of their own; an offboarding hands over their items in a role, erases the questions they asked and the marks that name them, and its report and receipt say so. A command line carries no such id, so `engram erase` and `engram export` take it in double quotes, as JSON writes it.
8. **No list and no migration can fail for it.** A list sent as one JSON parameter leaves out what no column can hold, which equals nothing stored. In a migration that reads bodies, a body its database refuses steps aside while the SQL runs and is put back byte for byte, with the fields that migration writes; a log that holds none runs the SQL it always ran.
9. **A prefix is of whole characters.** A grant's pattern that ends inside one names no one.

## Alternatives considered

- **Refuse the characters in content too.** Simpler to state. It loses what a tool or a paste gives, and the database never needed it: a body is JSON.
- **Replace them silently.** It makes two ids one by design.
- **Take any id and compare the record everywhere.** Each statement that names a principal would have to be asked twice, and the next one written would forget.
- **Tighten the schema's `Principal`.** The same schema reads stored events, so an older log would no longer parse.
- **Rewrite an older log's ids in a migration.** The chain commits to the stored bodies, and which of two people a mark stood for is not known.
- **A smaller limit, or none on arrays.** Nothing in the presets, the benchmarks or the fixtures nests past a few levels; 64 leaves room and is far below every reader's limit.

## Consequences

- No schema version, no migration number, no route, tool or command is added. The generated client does not change, since the rule is a refinement no JSON Schema states.
- The registered conditions read and write as before; no benchmark holds such text.
- A person whose identity provider gives an id with U+FFFD must be given another in the subjects file.
- An older item whose owner is so named belongs to the members of its scope in all but name: they read, close and correct it. Its owner no longer acts.
- An older item nested past 1,000 levels is kept and read, and can no longer be rewritten through the HTTP API.
- `verifyChain` accepts a column that holds the body's id exactly as that database keeps it, and nothing else. An attestation is digested over its actor in that same form, so what the check reads back is what was signed for. An attestation of a log older than this card, digested over the id itself, passes against the event's own actor alone.
- On SQLite the text of a column after U+0000 is not checked, since the driver does not give it back. Only someone who writes to the database can put it there, it was so before this card, and no decision reads whose a record is from the column.
- Left to the cards that own them: see `docs/tasks/GV72.md`, "Out of scope".

## Sources

- `docs/tasks/GV72.md`; cards GV59d1, RV4, E1.6, E9.7, TW16 and TW18
- `packages/core/src/text.ts`, `packages/core/src/plane/text-gate.ts`, `packages/core/src/plane/named-in-log.ts`, `packages/core/src/db/migrate-bodies.ts`
- `docs/log/2026-12-29-gv72-*.md`
