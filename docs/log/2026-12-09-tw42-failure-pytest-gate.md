---
date: 2026-12-09
author: claude-orchestrator
type: failure
card: TW42
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_pilot_design.py
  - research/tests/test_research_scripts.py
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The fix pass's first `uv run pytest research/tests -q` in a fresh worktree hung for over 30 minutes, idle, in `test_the_committed_design_is_what_the_script_computes`, which fetches pinned data when `.engram/upstream` is empty. Rerun with `ENGRAM_OFFLINE=1`, it skipped that test, and one other failed: `test_each_manifest_file_has_one_row_and_its_commit_is_in_the_history`, since the first merge of `post-dogfood` brought TW34's rows naming branch commit 6bbe5ef8.

**Why.** The network fetch has no timeout; the base's own follow-up (#305) had not yet landed when the branch merged it.

**Result.** A second merge of `origin/post-dogfood` (a3f3780d, with #305 and TW47) fixed the MANIFEST cells; every gate was rerun on it and passed, pytest 1337 passed and 1 skipped.

**Consequence.** Run the research gate offline in a fresh worktree.
