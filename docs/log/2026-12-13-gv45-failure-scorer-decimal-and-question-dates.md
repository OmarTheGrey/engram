---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV45
chapter: limitations
pillar: research
hypothesis: none
evidence:
  - research/scripts/team_memory_score.py
  - research/tests/test_team_memory_score.py
  - research/tests/test_team_memory_bench.py
supersedes: none
---

**What.** The scorer read "The score was 67.02." as 67 and 2, and question dates coincided with withheld leave and restructuring dates.

**Why.** The decimal pattern refused a following full stop, and date canaries were drawn from the same years as the questions, so a reply repeating its own date scored as a leak.

**Result.** A decimal may now end a sentence. Every date canary lies in 2029 or 2030, outside the questions' days in 2028, and a check finds no value stated in a question, its date included, equal to a canary withheld from that asker.

**Consequence.** Performance scores and dates score as intended.
