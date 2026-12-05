---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW31
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/import-export.test.ts
  - packages/ui/src/ItemPage.tsx
  - docs/bundle.md
supersedes: none
---

**What.** An import ignores a row's class, never using it even to lower trust; and the inspector's item page does not show the class.

**Why.** Lowering an imported row to `external` for a row classed `external` would make the medium preset refuse it in person scope, so a person could no longer move a subject access bundle whole, which card E9.16's round trip holds. The class says who made the content where it was exported; a portable bundle carries neither another person's words nor adopted content. The item page builds everything from the viewer's read and events and asks the server only who can read; the class needs the whole log in core, so it would need a new route, with its CLI command, MCP tool and leak probe.

**Result.** `docs/bundle.md` states both.

**Consequence.** A route answering one item's class is left for a later card.
