---
date: 2026-12-01
author: claude-agent
type: finding
card: PC1
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/tests/test_pilot_design.py
  - docs/tasks/backlog.md
supersedes: none
---

**What.** The test that holds the programme cap to the design checks only values written as `ENGRAM_SPEND_CAP_USD=`, and only in AGENTS.md, CLAUDE.md, card PC5 and the runbook.

**Why.** Raised by the verification of card PC3's follow-up and relayed by the orchestrator for a backlog row.

**Result.** A cap written in prose, or in the pre-registration, which quotes all five caps, is not held to `caps`; this card checked them by script against the design.

**Consequence.** Backlog row "The cap-consistency test reads one spelling".
