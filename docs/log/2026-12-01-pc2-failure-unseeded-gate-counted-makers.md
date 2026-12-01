---
date: 2026-12-01
author: claude-agent
type: failure
card: PC2
chapter: design
pillar: research
hypothesis: H4
evidence:
  - research/scripts/pilot_roster.py
  - research/tests/test_pilot_roster.py
  - docs/tasks/lead-decisions.md
  - "uv run pytest research/tests/test_pilot_roster.py"
supersedes: none
---

**What.** The unseeded fallback was gated on fewer than two makers with a seeded free model (and before that on models), where the lead's answer 4 of 2026-12-01 reads "only if card PC2 finds fewer than two free endpoints that honour it". A test pinned the wrong reading.

**Why.** When one per maker came in, the gate was moved to the count after the per-maker filter, which relaxes "Seed first" in a case the lead did not allow: two seeded NVIDIA endpoints would have let an unseeded model of another maker in. Review finding PC2-1.

**Result.** The gate now counts free endpoints that honour seed and pass every other criterion, before one per maker (`free_endpoints_passing_seeded`, 6 on 2026-12-01), and `check_entry` reads the same field. The corrected test fails three cases on the old code. The roster is unchanged.

**Consequence.** None on today's listing.
