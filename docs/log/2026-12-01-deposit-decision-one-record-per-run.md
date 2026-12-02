---
date: 2026-12-01
author: claude-agent
type: decision
card: DEPOSIT
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/decisions/0036-cassettes-beyond-the-repository.md
  - docs/conventions/deposit.md
supersedes: none
---

**What.** One Zenodo record per run: one runner config on one model, one archive, one cassette path and one committed deposit record, so a pilot of several configs makes several deposits.

**Why.** Card DEPOSIT left one record per run (ADR 0036) or per pilot open. Per run keeps ADR 0036 decision 1 unamended and keeps the record, the archive and the target one to one, so the fetch has a single path to check against the path the runner computes. One record per pilot would give one DOI per pilot, but needs either a multi-run record format or a record holding several archives, and an amendment of ADR 0036.

**Result.** The record format (`engram-deposit/1`) names one `config`, one `model` and one `target`, and a suite config is refused.

**Consequence.** Pilot H1 makes two deposits, pilot H4 three; the thesis cites one DOI per run's rows.
