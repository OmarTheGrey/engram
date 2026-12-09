---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW47
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - research/results/MANIFEST.md
  - research/tests/test_research_scripts.py
supersedes: none
---

**What.** In card TW47's fix pass, `uv run pytest research/tests -q` failed one test of 1,338: `test_each_manifest_file_has_one_row_and_its_commit_is_in_the_history`, on two MANIFEST rows (`h3-erasure-residue.json` among them) that name `6bbe5ef8`.

**Why.** That commit is on `tw34-delegation-act`, the branch card TW34 was squashed from (#298); post-dogfood's MANIFEST names it too, so the failure came in with the merge of post-dogfood. Its follow-up that rewrites the cells to the squash commit, as TW24's #304 did, has not landed.

**Result.** Not fixed here: the rows are TW34's, and this branch changes no MANIFEST row. Every other research test passes.

**Consequence.** It clears once TW34's follow-up rewrites the cells on post-dogfood.
