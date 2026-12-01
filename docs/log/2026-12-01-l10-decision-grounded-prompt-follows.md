---
date: 2026-12-01
author: claude-agent
type: decision
card: L10
chapter: design
pillar: plane
hypothesis: H3
evidence:
  - packages/core/src/lint/model.ts
  - fixtures/cassettes/l9-grounding-fixture
  - research/results/h3-l9-grounding.json
supersedes: none
---

**What.** The grounded contradiction prompt (card L9, `GROUNDED_PROMPTS`) follows the plain one: it is still built from the plain prompt's lines, so it gains the later-update line too, and L9's quote rule stays.

**Why.** Card L10 predates L9. Item 44 is a rule about what the lint flags, not about one request shape, and card PC8 step 3 compares the two shapes on the same states: different rules would confound it. The L9 run reads every fixture of the folder, so its row moves for the new pair anyway.

**Result.** The grounded contradiction prompt is 1,104 characters (was 888). The L9 fixture replays with 0 new of 54 calls; the new pair is flagged, its quotes found, at every seed.

**Consequence.** The L9 cassettes (36 rekeyed, 3 new) and the unregistered proof-of-concept row `h3-l9-grounding` move in this PR. If wrong, one line in `GROUNDED_PROMPTS` reverts it.
