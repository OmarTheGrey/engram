---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/src/instructions.ts
  - packages/mcp/test/skill.test.ts
  - packages/cli/test/mcp-cli-tools.test.ts
  - packages/core/test/unit/plane/offboard-plan.test.ts
supersedes: none
---

**What.** The review's smaller points, each a miss of the first pass: `memory_read` pointed to "the guard" with no fallback for a session without the govern toolset; the instructions dropped the policy sentence with no decision; `memory_erase` did not ask the person, though `EraseRequest` took `asked`; the plan named a count, not the set; the count parsed every row; the deferral had no card; AGENTS.md did not name the erase refusals; and the card placed item 2's check in `evaluate.ts`.

**Why.** Item-by-item building without a pass over the whole.

**Result.** Each now has a test asserting the fixed text or behaviour, failing before its fix, or is corrected in the document it names. The fallback's first wording put the descriptions at 6,813 of 6,800 characters; `memory_read`'s was shortened. Naming `memory_guard` there then failed the agent-fixes test (minor 6), so it names the guard tool without its name.

**Consequence.** None.
