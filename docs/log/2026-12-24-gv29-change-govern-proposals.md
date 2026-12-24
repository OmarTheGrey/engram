---
date: 2026-12-24
author: claude-orchestrator
type: change
card: GV29
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/tasks/GV29.md
  - docs/research/preregistration.md
  - research/tests/test_prereg.py
supersedes: none
---

**What.** Under "Proposed amendments, not yet registered", a subsection "Written by card GV29: the Govern measurements card PC13 leaves" with P9 (the service level as the latency arm's criterion), P10 (timing parity), P11 (the durability modes) and P12 (the surfaces), each with question, data, conditions, metric, interval, sample, seeds, cost, what counts against the claim, what was seen, and Holm.

**Why.** Card PC13 registered T7 and T12 as estimates only, and `research/results/h2-perf-budget.json`, which the claims ledger cites, was named by no section.

**Result.** Seven new tests failed first; 34 pass. The registered text and the earlier proposals are pinned by sha256; planted edits to each were seen to fail. Pilot-run code edited: none. Registered bytes: no registered line, config or result moved; no MANIFEST row changed. The card's guard ran: the 19 `RUNNER_FIXTURES` replays and `make bench BENCH=gatemem`, each exit 0.

**Consequence.** Registering any entry is a later amendment.
