---
date: 2026-12-01
author: claude-agent
type: finding
card: L10
chapter: evaluation
pillar: research
hypothesis: H3
evidence:
  - packages/core/src/lint/model.ts
  - packages/runner/src/lint-faults.ts
  - packages/runner/src/lint-fault-set.ts
  - research/results/MANIFEST.md
  - "make run CONFIG=research/configs/l3-lint-nli-fixture.json"
  - "uv run python research/scripts/h3_lint_nli.py --config research/configs/h3-lint-nli.json --out research/results/h3-lint-nli.json"
supersedes: none
---

**What.** Every byte the contradiction prompt and the new fixture reach, listed before regenerating (step 3).

**Why.** Anything outside the model-lint path that moved would stop the card.

**Result.** Only the runner's lint configs build model-lint requests (`lint-faults.ts`, `lint-fault-set.ts`); no registered condition does, as C2 to C5 run no lint. `GROUNDED_PROMPTS` derive from the plain prompt. Moved: the cassettes of `l3-lint-fixture`, `h3-lint-model-fixture` and `l9-grounding-fixture`; the rows `h3-lint-floor`, `h2-cost-table` and `h3-l9-grounding`; the L3 and L9 fixture runs' counts (51 to 54 calls), so the runner's and `test_l3_variance.py`'s expected counts. Not moved: `h3-lint-nli` (sha256 `22e3c122...` again), the NLI score cassettes (0 new of 72 and 452), every unsupported-claim cassette, every other fault fixture. Stale text left to the orchestrator: `docs/tasks/PC8.md` says the pilot counts 51 calls.

**Consequence.** The regeneration stayed inside the card's list, plus L9's folder and row.
