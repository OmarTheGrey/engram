---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/db/stored-json.ts
  - packages/core/src/plane/disclosures.ts
  - packages/core/test/property/whole-log-answers.test.ts
supersedes: none
---

**What.** On Postgres one item holding half an emoji or a NUL made the disclosures, the sources, a plan, why-not and the withheld counts fail, and go on failing.

**Why.** The plane stores what JSON.stringify writes, and Postgres refuses the whole text for such an escape anywhere in it. These statements read a field of the stored text by a cast.

**Result.** They read it by GV59d1's shared form, which cannot fail. Where that form may change a value, the row is returned and judged in JavaScript. SQLite's reader refuses text nested deeper than 1,000 levels, which the same form covers. The tests hold all three, in an item and in an asker's name.

**Consequence.** No statement here casts stored text itself.
