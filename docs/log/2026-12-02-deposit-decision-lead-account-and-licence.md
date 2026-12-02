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
supersedes: none
---

**What.** The lead answered card DEPOSIT's two questions on 2026-12-02: for the account, the option "Mine (the lead's)"; for the licence, the option "CC BY 4.0, third-party content excepted (Recommended)".

**Why.** A Zenodo deposit is public and permanent, so the card left both to the lead (ADR 0023, ADR 0036); ADR 0020 names no licence for data.

**Result.** Deposits are made from the lead's own Zenodo account, the pre-registration's. A production record must carry `CC-BY-4.0` and a statement that benchmark items and model replies keep their sources' licences and terms, with its benchmark's licence as `packages/bench/PINS.md` records it (`BENCHMARK_LICENCES`, checked against PINS.md by a test). Another licence, a placeholder such as `<LICENCE>`, a missing statement or a scripted model is refused in a production record; a sandbox record may carry any.

**Consequence.** The procedure is no longer a draft; card PC5 can deposit after its sandbox trial.
