---
date: 2026-12-01
author: claude-agent
type: decision
card: PC1
chapter: design
pillar: research
hypothesis: none
evidence:
  - docs/tasks/lead-decisions.md
  - docs/research/preregistration.md
supersedes: none
---

**What.** The pilot programme registers the lead's answer 6 of 2026-12-01 as its freeze: no code a pilot config runs changes between the merge of the last card that pilot depends on and its run, and the open cards of the second absorb plan merge when ready.

**Why.** The answer of 2026-11-28 (all thirty cards before the tag, a freeze until `MERGE=4`) was written for the full-size run, which no longer happens.

**Result.** Cards X22 and L10 land first, as answer 6 names them; both merged on 2026-12-01 (#184, #193).

**Consequence.** Each pilot card checks, before its live run, that nothing its configs run changed since its last dependency merged.
