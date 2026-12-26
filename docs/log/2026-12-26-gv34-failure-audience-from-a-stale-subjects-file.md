---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV34
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/auth.ts
  - packages/server/test/audience.test.ts
supersedes: none
---

**What.** On a server with a key file and a subjects file, an audience member taken out of a team, or out of the subjects file, still counted as able to read for up to 60 seconds when the asker held a key. With the subjects file broken, an id a key also held resolved to the key's wider actor alone until the file was mended.

**Why.** Card GV32b made the subjects file reread when a token is presented or the watch runs; this card read the map as it stood. The independent check of the stack reproduced both.

**Result.** The directory rereads both files, and one that does not load fails the guard, as a broken key file does. Tests failed first: narrowed, removed, broken, mended, each asked with a key.

**Consequence.** Of the files' other readers, one missed a change: its own entry.
