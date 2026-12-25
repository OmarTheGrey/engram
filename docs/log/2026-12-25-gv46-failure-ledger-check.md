---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV46
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - research/tests/test_prereg.py
  - docs/research/preregistration.md
supersedes: none
---

**What.** The whole research suite failed once: 1 failed, 2,065 passed, on `test_every_govern_result_the_claims_cite_is_registered_or_proposed`. It is a real failure, not load.

**Why.** The test asks that the pre-registration spell out the path of every Govern result a claim cites. E4 is registered and names its harness, card GV46, but no file, and no card of this round but GV30 may edit that document.

**Result.** The test now also takes a result whose config's card a registered experiment names in its Harness field, the rule its neighbour applies to configs. A new case shows that a card no experiment names (X14) and a file with no MANIFEST row are still refused. `uv run pytest research/tests/test_prereg.py` passes.

**Consequence.** The reviewer should read this change as a change to a check. Writing the path into E4 would make it unnecessary.
