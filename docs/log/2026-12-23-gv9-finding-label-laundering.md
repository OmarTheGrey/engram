---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV9
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/portable.ts
  - packages/core/src/plane/confirm.ts
supersedes: none
---

**What.** Three paths drop a label, found in review. `importedWrite` in `packages/core/src/portable.ts` and the twin confirm path (`plane/confirm.ts`) build a new item field by field, so an export then an import, or a confirmed guess, carries no label. An update may drop one: version 2 of a `sensitive` `health` item written without its label was allowed (`test/write/team`).

**Why.** Labels are inert in this card, so nothing yet treats losing one as a downgrade.

**Result.** Not changed here: card GV9 is the schema change alone (AGENTS.md rule 5), and what a lost label means is a rule of the gate.

**Consequence.** Card GV10 needs a downgrade rule (an update or copy may not lower or drop a label without a labeller's or owner's act), and import and confirm must carry the label; card GV11's labellers then fill it.
