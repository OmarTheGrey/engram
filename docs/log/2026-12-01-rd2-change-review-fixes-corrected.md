---
date: 2026-12-01
author: claude-agent
type: change
card: RD2
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/plane/write.ts
  - packages/core/src/actor.ts
  - packages/core/test/counterexamples/refusal-disclosure.test.ts
supersedes: docs/log/2026-12-01-rd2-change-review-fixes.md
---

**What.** The review fix pass as the superseded entry records it (RD2-2, RD2-3, RD2-4, RD2-7), with its consequence corrected.

**Why.** That entry said the import note and the mistyped-id text no longer differ from main for a model. Only the second holds; the first is the point of RD2-2 (the verification's wording note).

**Result.** The mistyped-id text is byte equal to main's (`explain: <id> names no read event`). The import note under a held id now differs from main: an import-sourced writer refused under an id it may not see is no longer told the cap's mention of the plane's item of that id or its kind, and gets the note a free id gets.

**Consequence.** A model calling explain on a mistyped id reads what it read on main; an import credential reads less about items it may not see.
