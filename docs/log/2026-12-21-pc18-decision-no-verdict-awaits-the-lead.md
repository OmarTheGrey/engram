---
date: 2026-12-21
author: claude-orchestrator
type: decision
card: PC18
chapter: design
pillar: research
hypothesis: H2
evidence:
  - research/analysis/h2.py
  - research/tests/test_h2_coprimary.py
supersedes: docs/log/2026-12-21-pc18-decision-no-verdict-stays-in-answer-rate.md
---

**What.** As the superseded entry: a session whose judge gave no completeness verdict leaves U and stays in H2's answer rate; a refused or capped session leaves both. The code is unchanged. The choice now awaits the lead's approval, together with the three pending corrections to the registration, before the `prereg-interim` tag; its entry in `unregistered_choices` says so (`status`).

**Why.** The focused re-review judged the reading defensible ("when its outcome cannot be scored (a judge that gave no verdict; ...)"; `action_ok` is the rule's) but a choice about which sessions enter a confirmatory co-primary test; the orchestrating session decided it waits for the lead. `docs/research/preregistration.md` is not edited.

**Result.** Labelled and tested.

**Consequence.** The tag waits on this approval too.
