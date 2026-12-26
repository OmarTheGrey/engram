---
date: 2026-12-26
author: claude-orchestrator
type: failure
card: GV36
chapter: limitations
pillar: govern
hypothesis: none
evidence:
  - packages/gateway/src/strict.ts
  - packages/gateway/test/strict.test.ts
supersedes: none
---

**What.** `strict` showed sentences that cite nothing, wherever its idea of a sentence's end was too narrow.

**Why.** It knew the stops of English and Chinese, one line end and a few closers, and tests written from the same idea passed.

**Result.** The review showed 24 texts: Hindi, Urdu, Arabic, Armenian and Ethiopic stops, tags, superscripts, other line ends, a wrapped citation, a stray number, a citation after an over-long sentence. All are refused now, and the property draws from them.

**Consequence.** What no splitting can stop is tested as passing and said in the README: words in one sentence with a citation, a table's row, a script without stops.
