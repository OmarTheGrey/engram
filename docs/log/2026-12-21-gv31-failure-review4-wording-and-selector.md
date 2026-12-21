---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/view/src/knowledge.ts
  - packages/view/src/provenance.ts
  - packages/view/src/diff.ts
  - packages/cli/src/commands.ts
  - packages/server/test/noninterference.test.ts
  - packages/server/src/routes.ts
supersedes: none
---

**What.** The fourth review's non-blocking findings, all closed:
- Four wordings printed "undefined" under the option: the Knowledge lineage, an item version's label, a diff side and twin confirm's link. Each now names an event by id or time.
- The settings selector test checked names only, so a setup mapped to a setting it never changes passed.
- The audit fix lacked a note on its opened rows.
- Under the option a broken log's refusal named the break's position.

**Why.** The third pass searched the inspector and the TUI for seq consumers, not the view's other modules or the CLI, and mapped settings by name.

**Result.** The settings test now asks each setup what the handler is given; it found one wrong mapping and the new flag unmapped. Each fix has a test and a caught plant.

**Consequence.** A setup mapped to a setting must change it.
