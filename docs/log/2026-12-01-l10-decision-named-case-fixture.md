---
date: 2026-12-01
author: claude-agent
type: decision
card: L10
chapter: design
pillar: plane
hypothesis: H3
evidence:
  - fixtures/faults/model/contradiction-update.flag.json
  - packages/core/test/unit/lint/model.test.ts
  - research/configs/l3-lint-nli-fixture.json
supersedes: none
---

**What.** The later-update pair is its own fixture file, `contradiction-update.flag`, beside the flag and near-miss pair ADR 0008 asks of each lint, and the catalogue test now names it as the one case fixture.

**Why.** Adding the two items to `contradiction.flag` would pair them with its other items (they share "the") and move card L7's NLI fixture, which reads that file and would need new scores from the local model. The catalogue test was an exact list of the pairs; it now lists the pairs and this case, so an unplanned file still fails it.

**Result.** `faults.ts` writes every other fixture byte for byte as before; the NLI fixture replays with 0 new calls and 0 new of 72 scores.

**Consequence.** Fixture order puts the case first (`-` sorts before `.`). If wrong, the pair moves into `contradiction.flag` and L7's scores are computed.
