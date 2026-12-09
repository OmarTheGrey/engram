---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW46
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/twin/temporal.ts
  - packages/core/test/unit/twin/temporal.test.ts
supersedes: none
---

**What.** The near-duplicate helper missed equal names written with different Unicode: "Sean O’Brien Consulting" against "Sean O'Brien Consulting", and "José García Martínez" in NFD against NFC, matched neither exactly nor fuzzily.

**Why.** The exact form only lower-cased and collapsed spaces, as Graphiti's does for ASCII; extracted and pasted names arrive in either encoding.

**Result.** Both forms now apply NFKC and read U+2018, U+2019 and U+02BC as an apostrophe; the fuzzy form also leaves out Arabic's optional marks (U+064B to U+065F, U+0670) and the tatweel, since a name is written with or without them alike. Tests cover all three; each failed first.

**Consequence.** Latin accents are not folded: "Jose" and "José" stay distinct letters, so only Jaccard decides, a limit TW25 and TW26 inherit.
