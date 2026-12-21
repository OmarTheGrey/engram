---
date: 2026-12-14
author: claude-orchestrator
type: decision
card: GV31
chapter: design
pillar: govern
hypothesis: none
evidence:
  - packages/server/src/disclosure.ts
  - packages/core/src/policy/person-acts.ts
supersedes: none
---

**What.** Kept on the declared list: `actsPlan`'s `plan`, and `guard`'s `filtered` and `adoption.age_ms`.

**Why.** A plan of the asker's own row says `set at seq N` (card TW62's words), and a delegated act must name the plan word for word, so the server cannot rewrite it without moving that decision; the row's id already names it, so core's words could drop the seq, a follow-up outside the card's files. The guard's two fields keep card GV1's reasons: `filtered` counts only items in the asker's reach; the adoption's age is whole seconds, one value for every asker.

**Result.** Report mode uses `plan`; the guard's fields never differed in any run, as card GV1 argues.

**Consequence.** A card owning `person-acts.ts` may take the seq out of the plan words.
