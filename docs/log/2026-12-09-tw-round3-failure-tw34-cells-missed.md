---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW34
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - docs/log/2026-12-09-tw47-failure-manifest-commit-cell.md
  - docs/log/2026-12-09-orch-tw34-manifest-cell.md
  - "uv run pytest research/tests -q -k \"manifest or ancestor\""
supersedes: none
---

**What.** Card TW34's MANIFEST commit cells were not rewritten at its squash merge (#298, `1f00fa9e`): the rows of `h3-erasure-residue.json` and `h3-erasure-residue-shred.json` still named the branch commit `6bbe5ef8`.

**Why.** A squash rewrites the branch's commits, so each card's merge is followed by a pull request naming the squash commit (as #304 did for TW24); for TW34 it was missed.

**Result.** Card TW47's fixer found it when `test_each_manifest_file_has_one_row_and_its_commit_is_in_the_history` failed on its branch. #305 (`565b2010`) rewrote the two cells, and the research tests then passed 1,338.

**Consequence.** Before and after every squash merge, the orchestrating session runs the ancestry tests: `uv run pytest research/tests -q -k "manifest or ancestor"`. Every later merge of the round ran them.
