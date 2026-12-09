---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW24
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/approvals.ts
  - packages/mcp/src/agent/tools.ts
  - packages/cli/src/tui/screens/form.ts
  - packages/cli/test/tui/batch-review.test.ts
  - test/e2e/approvals-batch.e2e.test.ts
supersedes: none
---

**What.** Three choices. Each plan entry carries its item's content, which only the owner's plan holds; over MCP it reaches the model only inside the memory tag (ADR 0060, decision 6), each item under the rule that held it; the structured answer still withholds it. A provenance kind is a filter alone or with the others (`written_as` over MCP, whose listing refuses `kind`). The TUI's confirm step is `A` on the plan's result, which runs the plan's own command line with `--confirm` and its code through the router's confirmation; `review approve` and `reject` take no item when a filter names the requests.

**Why.** A review by ids alone is no review; the kind sets an agent's words apart; the TUI could only plan.

**Result.** Tests on each surface, a browser test included.

**Consequence.** The plan answer is larger; MCP names the first 20, then counts.
