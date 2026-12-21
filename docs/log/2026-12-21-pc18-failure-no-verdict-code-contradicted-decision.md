---
date: 2026-12-21
author: claude-orchestrator
type: failure
card: PC18
chapter: implementation
pillar: research
hypothesis: H2
evidence:
  - research/analysis/h2.py
  - docs/log/2026-12-14-pc18-decision-h2-outcomes-and-exclusions.md
supersedes: none
---

**What.** The decision entry of 2026-12-14 says a session whose judge gave no completeness verdict "leaves U only"; the first fix pass's code removed it from the answer rate too, and its change entry said so, without superseding the decision.

**Why.** The first review read the Statistics section's exclusion as session-wide; the fix changed the code and its test but left the decision entry standing, so the record and the code disagreed.

**Result.** The re-review caught it (finding 7). The code now follows the decision, recorded again in a superseding entry that quotes the registration and lists the choice in the table's `unregistered_choices`.

**Consequence.** A change that reverses a recorded decision supersedes that entry in the same commit.
