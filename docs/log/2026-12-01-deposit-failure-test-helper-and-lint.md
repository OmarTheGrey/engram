---
date: 2026-12-01
author: claude-agent
type: failure
card: DEPOSIT
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_fetch_cassettes.py
  - "uv run ruff check research"
supersedes: none
---

**What.** The first run of the new tests had two failures in the tests themselves, and the first lint pass found fourteen problems.

**Why.** The test helper that writes a deposit record took the archive's bytes as a parameter named `archive`, so a test overriding the record's `archive` field passed it twice (TypeError). Ruff found long lines, an unused noqa, nested `with` statements and an unescaped `match=` pattern; mypy found three typing gaps.

**Result.** The parameter was renamed `payload`; the lint findings were fixed without disabling a rule. 72 tests pass, ruff and mypy are clean. A mutation check followed: removing the member hash check, the run-path check, the key shapes or the dogfood markers each fails one to nine tests.

**Consequence.** Nothing beyond this card.
