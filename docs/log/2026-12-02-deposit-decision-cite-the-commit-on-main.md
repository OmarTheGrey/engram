---
date: 2026-12-02
author: claude-agent
type: decision
card: DEPOSIT
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/conventions/deposit.md
  - research/scripts/fetch_cassettes.py
  - "uv run pytest research/tests/test_fetch_cassettes.py -k history"
supersedes: none
---

**What.** A deposit is made only after the pilot's results pull request has merged; its record cites the squash commit on main, and the record lands in a follow-up pull request.

**Why.** Card DEPOSIT's review (finding DEPOSIT-1): the first procedure cited the branch's results commit, which a squash merge leaves off main and GitHub may collect, while the Zenodo record citing it is permanent. Result rows met the same problem three times (#198, #200, #204).

**Result.** `committed_record_problems` refuses a committed record whose commit is not an ancestor of HEAD (skipped in a shallow clone), or which is a sandbox record; `check` runs it, and a test runs it on every committed record and on a synthetic one with HEAD's parent, an absent commit and a sandbox environment.

**Consequence.** Each pilot's deposit takes one follow-up pull request after its results merge.
