---
date: 2026-12-02
author: claude-agent
type: decision
card: DEPOSIT
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/tasks/lead-decisions.md
  - docs/conventions/deposit.md
  - "uv run pytest research/tests/test_fetch_cassettes.py -k production"
supersedes: docs/log/2026-12-02-deposit-decision-lead-account-and-licence.md
---

**What.** The lead chose the options "Mine (the lead's)" for the Zenodo account and "CC BY 4.0, third-party content excepted (Recommended)" for the licence; card DEPOSIT reads them as follows.

**Why.** The first reading's statement put the configs and scripts a record names under CC-BY-4.0, though they are repository files under Apache-2.0 (ADR 0020) and not in the deposit, and omitted the project's prompts inside the cassettes (verification finding V-1).

**Result.** Deposits come from the lead's own Zenodo account. `CC-BY-4.0` covers the deposit record, its file hashes, and the project's own prompts, tool definitions and context fields in the cassettes. Code and configs stay under Apache-2.0. Benchmark items, ported benchmark prompts and model replies keep their sources' licences and terms, with each benchmark's licence from PINS.md. A production record must carry this licence and statement word for word.

**Consequence.** Card PC5's Zenodo description copies the corrected statement.
