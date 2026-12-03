---
date: 2026-12-03
author: claude-agent
type: decision
card: LD3
chapter: design
pillar: research
hypothesis: none
evidence:
  - research/scripts/fetch_cassettes.py
  - research/tests/test_fetch_cassettes.py
  - docs/conventions/deposit.md
  - docs/tasks/lead-decisions.md
  - "uv run pytest research/tests/test_fetch_cassettes.py"
supersedes: none
---

**What.** The deposit statement is corrected: Zenodo's metadata (title, description, creators, keywords) is CC0; the deposited files are CC BY 4.0. Decision 5 of card LD3, the orchestrating session's under the lead's instruction "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me".

**Why.** Zenodo's General Policies (https://about.zenodo.org/policies, "Access and Reuse", read 2026-12-03): "Metadata is licensed under CC0, except for email addresses". Card DEPOSIT's statement said CC BY 4.0 covered "this deposit".

**Result.** `THIRD_PARTY_STATEMENT` names the files, the metadata's CC0 and the policy's address; a new test checks it and fails on the old wording (mutation checked); 130 tests pass. Code and configs stay Apache-2.0; third-party content keeps its terms. No step of card PC5's file asked whether Zenodo's metadata is CC0, so none was removed.

**Consequence.** Card PC5's Zenodo description copies the corrected statement.
