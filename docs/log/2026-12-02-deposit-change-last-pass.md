---
date: 2026-12-02
author: claude-agent
type: change
card: DEPOSIT
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/fetch_cassettes.py
  - research/tests/test_fetch_cassettes.py
  - "uv run pytest research/tests/test_fetch_cassettes.py"
supersedes: none
---

**What.** Card DEPOSIT's last pass after the verification of its fix pass: findings V-1 to V-4 and three nits.

**Why.** The verification found the licence statement inaccurate, the ancestor check run against HEAD, `$` in the name patterns matching before a trailing newline, and the proxy-run entry overstated.

**Result.** The statement is reworded (its decision entry superseded). A committed record's commit must be an ancestor of `origin/main`, else a local `main`, else HEAD with a note, so a record in the pilot's own pull request fails before the squash; a throwaway git repository tests it. Every name check uses `fullmatch`, a trailing newline is refused. Proxy benchmarks are refused by rule. Nits: a config outside the repository is refused cleanly, a Bearer match needs a token-like value, and each quoted option's gloss is marked as this card's. Tests: 119 before, 129 after; five new mutants each fail.

**Consequence.** Ready for card PC5.
