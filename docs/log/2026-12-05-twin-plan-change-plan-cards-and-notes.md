---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TWIN-PLAN
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - docs/tasks/twin-plan.md
  - docs/research/twin/README.md
  - docs/readings/litreview/README.md
supersedes: none
---

**What.** The Twin plan is added: `docs/tasks/twin-plan.md`, forty-three card files `docs/tasks/TW1.md` to `TW43.md` (TW1's came with #245), six studies in `docs/research/twin/`, forty-three reading notes, ADR 0063 and a roadmap section.

**Why.** The lead asked on 2026-12-05 for research and cards to make Twin an employee digital twin.

**Result.** Each plan entry was expanded into its card by an agent that read the code first. They found more than forty places where the plan's first draft did not match the code: the approval queue has no request kind, core cannot see delegation, a new policy option needs its own schema-only pull request. The plan was corrected, three cards were split and two added, making forty-three. An independent review then found eleven faults, the gravest a loose statement of the lead's freeze; all were fixed.

**Consequence.** Cards are worked in the plan's order. The literature review counts 219 notes.
