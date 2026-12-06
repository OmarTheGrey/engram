---
date: 2026-12-06
author: claude-orchestrator
type: failure
card: TW-HANDOVER
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/results/MANIFEST.md
supersedes: none
---

**What.** The orchestrating session's helper that points a card's MANIFEST cells at its squash commit wrote its log entry with a fixed date, 2026-12-05, and an outdated commit trailer. Caught before the TW40 follow-up ran on 2026-12-06; a copy with the date and trailer corrected made #269.

**Why.** The helper was written on 2026-12-05 with the date typed in.

**Result.** #269's entry is dated 2026-12-06.

**Consequence.** A helper that writes a log entry takes the date from the clock, not from its text.
