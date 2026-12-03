---
date: 2026-12-03
author: claude-orchestrator
type: decision
card: E1.6c
chapter: design
pillar: govern
hypothesis: none
evidence:
  - docs/decisions/0038-tamper-evident-log-that-keeps-erasure.md
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** Card E1.6c's amendment to ADR 0038 is accepted under the lead's delegation: `engram log verify` answers OK only when a signed checkpoint given with `--checkpoint`, verified under the pinned key, covers the whole chain; a checkpoint read from the log never makes OK.

**Why.** The delegation of 2026-11-28 covers amendments that contradict no accepted decision. This one narrows decision 7's verdict to what the code can show, after finding RDV-2. The review found two wording issues (the trust in the outside file was unstated; the note advised signing a cut log), both fixed with tests.

**Result.** The amendment's status line names this acceptance.

**Consequence.** The lead may overturn it; OK would then again cover a log cut back to a stored checkpoint.
