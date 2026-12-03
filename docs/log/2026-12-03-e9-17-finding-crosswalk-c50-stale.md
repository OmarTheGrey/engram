---
date: 2026-12-03
author: claude-agent
type: finding
card: E9.17
chapter: evaluation
pillar: govern
hypothesis: none
evidence:
  - research/configs/crosswalk.json
  - research/results/MANIFEST.md
  - docs/tasks/backlog.md
supersedes: none
---

**What.** The crosswalk's claim C50 (Gate D's dogfood) still gives as its gap that "no card covers the Knowledge profile's dogfood", which this card makes stale; its `tests` list is empty, and could name `packages/core/test/unit/dogfood-knowledge.test.ts` beside the twin's report tests.

**Why.** Editing `research/configs/crosswalk.json` regenerates `research/results/h1-crosswalk.json` and moves its MANIFEST row, which this card may not move.

**Result.** Left unchanged; the backlog row "Crosswalk C50: Gate D's dogfood" now says the Knowledge dogfood has its kit and no run. The claims ledger's `dogfood-zero-violations` wording ("only the violation report's tooling exists") stays true.

**Consequence.** For the orchestrator or the next card that touches the crosswalk: restate C50's gap and add the test, with the row's new sha256 and a measurement entry.
