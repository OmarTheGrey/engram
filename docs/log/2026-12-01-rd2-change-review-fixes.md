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
  - packages/core/src/visible.ts
  - packages/core/src/actor.ts
  - packages/core/test/counterexamples/refusal-disclosure.test.ts
  - docs/design/screens/explain.ansi
supersedes: none
---

**What.** The review's three should-fix items and two notes, fixed: an opaque refusal now carries the provenance note a free id gets (RD2-2); the promotion event and the retire reason show the successor by one rule, to its maker, to a reader of the target scope, or by the by-id rule (RD2-4); an unknown read id keeps main's message, which another actor's read now takes (RD2-7); the server README, the TUI design doc, a test comment and the explain screenshot follow the 404 and the withheld count (RD2-3).

**Why.** `docs/log/2026-12-01-rd2-finding-review-notes.md` lists the review and what stays open.

**Result.** Three new tests in `refusal-disclosure.test.ts` (12 in all), each failing on a mutant of its fix (the note recompute, the maker exemption, the target-scope rule).

**Consequence.** The import note and the mistyped-id text no longer differ from main for a model.
