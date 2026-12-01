---
date: 2026-12-01
author: claude-agent
type: change
card: DEPOSIT
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/fetch_cassettes.py
  - research/tests/test_fetch_cassettes.py
  - docs/conventions/deposit.md
  - "uv run pytest research/tests/test_fetch_cassettes.py"
supersedes: none
---

**What.** Card DEPOSIT adds `research/scripts/fetch_cassettes.py` (`fetch`, `check`, `pack`), `make fetch-cassettes RUN=<run>`, the deposit procedure `docs/conventions/deposit.md`, and deposit records as their own configs in `research/configs/deposits/<run>.json`.

**Why.** ADR 0036 decision 1 requires a fetch script and a deposit procedure, and ADR 0054 decision 10 makes every pilot card deposit its live cassettes; neither existed (card ADRC, finding F5).

**Result.** Before this card, no live cassette folder could leave the machine that recorded it. Now `fetch` checks the archive's sha256 and every member against the record before writing anything into the run's cassette path, and `pack` refuses a provider key, dogfood content or a non-cassette file before writing an archive. 72 tests pass offline. No record is committed yet: no real deposit was made.

**Consequence.** Cards PC5 to PC9 deposit by the procedure once the lead names the account holder and the licence.
