---
date: 2026-12-26
author: claude-orchestrator
type: finding
card: GV35
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/text-index.ts
  - packages/core/src/plane/before-read.ts
  - packages/pi-extension/README.md
  - docs/tasks/GV56.md
supersedes: none
---

**What.** Two costs of a guarded prompt lie outside its deadline. (1) The index's fetch seeks each distinct word in each partition; the deadline lowers its row limit only. The second review timed a pasted prompt of 3,000 words at about 70 ms and one of 10,000 at about 215 ms under a 50 ms deadline (indicative). (2) The retention sweep before each prompt reads each scope's items: 2,003 and 1,337 rows for two scopes of a 3,333-item store.

**Why.** Card GV7 bounded what a fetch returns, on short questions; every surface has swept since card E2.4.

**Result.** Both cuts are honest: the long prompt's guard returns nothing and says so. The sentences claiming the deadline bounds the fetch are corrected.

**Consequence.** Card GV56 takes both. A cap on words changes what a cut means in the reason, the score's shares and why-not, so it needs a card.
