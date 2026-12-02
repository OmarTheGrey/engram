---
date: 2026-12-01
author: claude-agent
type: decision
card: ADRC
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/decisions/0010-retention-retires.md
  - docs/decisions/0007-write-gate-and-source-isolation.md
  - docs/decisions/consistency.md
supersedes: none
---

**What.** ADR 0010 gains an amendment (AM5) naming ADR 0007's card RD2 amendment: the two refusals decided again at the commit keep `engram/write/erased` for any writer, and ADR 0010's RD2 sub-bullet describes the refusal at the decision.

**Why.** Pair E5: ADR 0010's sub-bullet says `engram/write/erased` goes only to a member; ADR 0007's amendment of the same card keeps the commit's exception.

**Result.** The code follows ADR 0007 (`packages/core/src/plane/write.ts`); the race window already has the backlog row "Erased ids at the commit".

**Consequence.** Both RD2 texts still await acceptance (question 1 of `docs/decisions/consistency.md`).
