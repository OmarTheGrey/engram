---
date: 2026-12-24
author: claude-orchestrator
type: finding
card: GV32
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/tasks/GV32b.md
  - packages/core/src/side-tables.ts
  - packages/server/src/disclosure.ts
  - docs/tasks/GV10.md
supersedes: none
---

**What.** Five things card GV32's text does not name that its behaviour must handle. A membership change can change what an actor reaches, so it must raise card GV4's reach epoch. Card GV23 left `GuardStats.coldNext` for card GV32 to call on a policy change. Card GV10 says its partition index is rebuilt on a policy change and that card GV32 records it. A rolled-up read event (card GV18) keeps a stub in the events table, whose form with `policy_sha256` is undecided. GV31's disclosure constraints pin an event's `schema_version` to at most 2 and list no `policy_sha256`.

**Why.** Read while building the schema change against the merged cards.

**Result.** Each is a point of docs/tasks/GV32b.md. None applies before GV32b, since nothing writes the field yet.

**Consequence.** GV32b closes them or records why not.
