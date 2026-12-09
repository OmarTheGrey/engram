---
date: 2026-12-08
author: claude-orchestrator
type: finding
card: TW25
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/ingest.ts
  - packages/runner/src/extract.ts
supersedes: none
---

**What.** A verbatim sub-span can change what the person meant: "like Python", quoted from "I do not like Python at all", passes the span check and lands as `import`.

**Why.** The span check proves the quote is the person's characters at the stated place; it cannot judge whether the cut keeps the sentence's sense.

**Result.** The review's probe landed the sub-span as an `import` candidate. The card's Risks name the case; nothing changed in this pass.

**Consequence.** Every candidate still waits for the person in card TW24's review, which is where such a cut is caught. A later check could require a verbatim span to cover a whole clause.
