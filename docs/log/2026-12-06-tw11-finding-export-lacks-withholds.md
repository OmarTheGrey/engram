---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW11
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/export.ts
  - docs/bundle.md
supersedes: none
---

**What.** A person's memory bundle (`engram export`) does not carry their withholds and pauses, where card TW40's review added the person's declared opt-outs (bundle version 3).

**Why.** Card TW11's scope names the read path, the side table and the surfaces; the bundle's format, its version and the import side are another card's, and a withhold names item ids an import does not keep (it gives each row a new id).

**Result.** Not built. The withholds are erased with the person at offboarding, as rule 10 asks; a portable export simply leaves them behind.

**Consequence.** A finding for the export's next card (or card TW29's check of the register): carry each row with its item mapped through the import's id map, as version 4.
