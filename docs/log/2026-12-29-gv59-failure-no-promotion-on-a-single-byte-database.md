---
date: 2026-12-29
author: claude-orchestrator
type: failure
card: GV59
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/evidence.ts
  - packages/core/test/db/single-byte.test.ts
  - docs/postgres.md
supersedes: none
---

**What.** In a Postgres database of a single-byte encoding, such as the WIN1252 that initdb takes on Windows by default, no promotion could be made and no approval queue shown. It was so from #415 on.

**Why.** Two statements sent a character of the plane's own that such an encoding lacks: the mark of a lost character, asked of authors, and the byte order mark, asked of duplicates. Postgres refuses the whole statement. The suites run in UTF-8, so none showed it; the residue check, whose server took the system's encoding, did.

**Result.** On Postgres authors are asked for by length in bytes, and the byte order mark is sought as bytes. A test runs every act with plain letters in a WIN1252 database, the queue's tables complete and behind.

**Consequence.** UTF-8 stays what a log asks for: another encoding refuses text it lacks.
