---
date: 2026-12-23
author: claude-orchestrator
type: decision
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tools/workspace.ts
  - packages/core/src/plane/offboard.ts
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/src/instructions.ts
supersedes: none
---

**What.** Four choices. A `memory_erase` run without a bound plan (outside the MCP dispatch) names none, so a delegated one is refused: it fails closed rather than wording the plan again. The plan names the full sha256 of the ids, sorted in JavaScript so both backends agree. `memory_read`'s description says "use the guard tool where listed" without naming it, against the review's suggestion: descriptions are not trimmed by `--toolsets`, and agent-fixes minor 6 holds that none names an unlisted tool; rule 2 names it with the fallback. The instructions' policy sentence returns, shortened.

**Why.** The lead's delegation of 2026-12-03 ("Take any decisions necessary to close open items to the best of your judgement and leave nothing to me"). The ids add little a member could not count already.

**Result.** The review's recommendation adopted, with these choices.

**Consequence.** Later plan-carrying tools use `ToolPlan.bound`.