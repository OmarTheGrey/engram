---
date: 2026-12-07
author: claude-orchestrator
type: failure
card: PC10
chapter: implementation
pillar: research
hypothesis: none
evidence:
  - research/tests/test_pilot_roster.py
  - research/configs/pilot-roster.json
supersedes: none
---

**What.** The first roster rewrite put the fallback slot second among the fixed slots, and two roster tests failed.

**Why.** `test_the_judge_runs_at_reasoning_effort_none_or_is_not_pinned` and `test_a_fixed_slot_no_endpoint_qualifies_for_is_reported_unpinned_with_reasons` read the judge as `fixed_slots[1]`.

**Result.** The fallback slot moved last, after B1; the roster derived again and the file passed, 40 tests.

**Consequence.** None; the tests' index is left as it is, and the roster's order is M1, judge, B1, M1-fallback, then the rule's other slots.
