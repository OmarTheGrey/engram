---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV47
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/scripts/fetch_cassettes.py
  - research/tests/test_fetch_cassettes.py
supersedes: none
---

**What.** The deposit check refused the judge check's committed cassettes: it expects every cassette of a benchmark to carry an item of that benchmark's name, and the second judge keys its calls on the GateMem reply it judges (`gatemem/<checkpoint>`), as the deciding judge does.

**Why.** `ITEM_PREFIX` in fetch_cassettes.py named only the lint and replay configs whose items carry another prefix.

**Result.** `judge-check` maps to `gatemem` there, with its licence line beside GateMem's; test_fetch_cassettes.py passes on every committed fixture run, the judge check's included, so the live run's cassettes can be deposited by docs/conventions/deposit.md.

**Consequence.** A new runner benchmark whose calls carry another benchmark's items needs its line in `ITEM_PREFIX`.
