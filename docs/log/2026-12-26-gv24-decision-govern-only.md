---
date: 2026-12-26
author: claude-orchestrator
type: decision
card: GV24
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/ui/src/frozen/types.ts
  - packages/ui/src/Told.tsx
  - test/e2e/govern-only.e2e.test.ts
  - docs/design/frozen-products.md
  - docs/roadmap.md
supersedes: none
---

**What.** The console is Engram Govern alone, on the lead's words: "and omit anything to do with the twin and distill products since theyre currently frozen and will not be developed". Four pages go (Twin profile, Ask a twin, Not recorded, Procedures), with the asks in Who was told and the products' parts of the queue, the Workspace and an item's page.

**Why.** One file that `#frozen` resolves to decides it, so the shipped bundle holds none of their code; a flag in the code would ship it.

**Result.** Their code stays, tested on a second build that nothing serves. Who was told stays, for the reads through grants it records; entries that are no read are counted. A frozen product's request is still listed, never hidden. The People group is gone.

**Consequence.** Cards GV24b, GV24d and GV24e lose their items of those products.
