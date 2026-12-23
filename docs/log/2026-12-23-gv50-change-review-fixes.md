---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tools/workspace.ts
  - packages/cli/src/tools/context.ts
  - packages/cli/src/tools/agent.ts
  - packages/core/src/plane/offboard.ts
  - packages/core/src/policy/person-acts.ts
  - packages/mcp/src/instructions.ts
  - packages/mcp/skill/rules.md
  - packages/cli/test/mcp-cli-tools.test.ts
  - packages/core/test/unit/plane/offboard-plan.test.ts
  - docs/tasks/GV51.md
supersedes: none
---

**What.** The review's fixes. `ToolPlan.bound` binds the plane's offboarding plan into the confirm token and `ToolContext.confirmed` hands it to the run, which sends it as shown; `memory_erase` asks the person through elicitation first. `plans.offboard` names the sha256 of the person scope's item ids beside their count, read by id from the `items_scope` index, not by parsing every row. `memory_read`'s description points to the guard tool where listed, and rule 2 names `memory_guard`, `memory_read` otherwise. The instructions keep the policy sentence, shortened, with two other lines trimmed (2,496 of 2,500). Card GV51 tracks items 6 and 7; AGENTS.md's serve and mcp lines name the erase refusals; ADR 0071's amendment and GV50's item 2 wording match the code.

**Why.** An independent review of the branch.

**Result.** Four new tests on SQLite and embedded Postgres pass.

**Consequence.** None beyond the card.
