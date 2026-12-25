---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV10
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/server/test/noninterference.test.ts
  - sdk/openapi.json
supersedes: none
---

**What.** Under `responses.noninterference`, POST /erase's answer leaves out `report.erased.events_redacted`, declared removed; a witness pair (a colleague's derived item, then that colleague's lint, before A's own offboarding) exercises it. Without the option the count is answered as before; `engram erase` prints it on the machine.

**Why.** The kit's random pairs changed with the new hidden kind and drew this case: an offboarding redacts others' lint evidence about the person's items, so the count moves with acts the person cannot see. The leak predates the card. Removing the count keeps the redaction itself; counting only what the asker may see would need a second pass over the log.

**Result.** Under the lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"). Both noninterference modes pass on SQLite and embedded Postgres.

**Consequence.** The served contract's noninterference schema drops the field.
