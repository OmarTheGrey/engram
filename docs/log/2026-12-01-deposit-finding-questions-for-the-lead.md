---
date: 2026-12-01
author: claude-agent
type: finding
card: DEPOSIT
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - docs/conventions/deposit.md
  - docs/tasks/DEPOSIT.md
supersedes: none
---

**What.** The deposit procedure stays a draft until the lead names two values the card reserves for the lead: who holds the Zenodo account (`<ACCOUNT>`), and the deposit's licence (`<LICENCE>`).

**Why.** A Zenodo deposit is public and permanent, as the pre-registration's was (ADR 0023). ADR 0020 decides the code's licence, Apache-2.0, and names none for data; the cassettes hold benchmark content under each benchmark's own licence and model replies under each provider's terms, which the licence choice must respect.

**Result.** `docs/conventions/deposit.md` carries both as named blanks; `pack` requires `--license` and the record refuses an empty one; nothing defaults.

**Consequence.** Card PC5 cannot make its real deposit until both are named; its sandbox trial needs neither.
