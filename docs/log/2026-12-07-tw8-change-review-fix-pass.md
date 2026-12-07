---
date: 2026-12-07
author: claude-orchestrator
type: change
card: TW8
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/confirm.ts
  - packages/core/src/plane/confirm-link.ts
  - packages/core/test/unit/plane/confirm-review.test.ts
  - packages/cli/test/tui/confirm.test.ts
  - packages/server/test/leakage.test.ts
supersedes: none
---

**What.** The review's nine findings, each closed. 1: `engram/confirm/already`, in the slot and at the commit; two calls at once land one statement (SQLite, Postgres). 2: the profile's `confirms` and the export's clause come from `ItemOrigin.confirms` (ref and reason), never the ref alone. 3: the side-table wording fixed; `make api`. 4: `asked` refused unless delegated. 5: a held statement id answered as `Plane.write` answers it; `id` probes in the leak suite. 6: a Cedar test. 7: an ended window kept. 8: the schema-leaf finding corrected. 9: the inspector shows the words before Confirm as mine, guessed notes too; the TUI's g picks the guess; the CLI prints the words.

**Why.** The independent review.

**Result.** Pilot-run code edited: `plane/origins.ts`, `portable.ts`, `twin/profile.ts`, `twin/slots.ts`, `dogfood.ts`, `plane.ts`, `routes.ts`, `contract.ts`. Registered bytes: unchanged (2026-12-07 finding).

**Consequence.** ADR 0067 amended in place.
