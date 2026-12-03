---
date: 2026-12-03
author: claude-orchestrator
type: decision
card: E9.6
chapter: design
pillar: distill
hypothesis: none
evidence:
  - docs/decisions/0046-replay-validation-source.md
  - docs/tasks/lead-decisions.md
supersedes: none
---

**What.** Card E9.6's amendment to ADR 0046 is accepted: a replay may be carried by the inspector's admit route, in place only, for a verified actor; it is refused with 403 under `--insecure-loopback`.

**Why.** The lead's instruction of 2026-12-03, "Take any decisions necessary to close open items to the best of your judgement and leave nothing to me". The card's review found five important issues (widening through admit among them) and its verification found every one closed with a test; the plane still cannot verify replay outcomes, as the amendment states.

**Result.** The amendment's status line names this acceptance.

**Consequence.** The lead may overturn it; the admit route would then be removed and replays stay off every surface.
