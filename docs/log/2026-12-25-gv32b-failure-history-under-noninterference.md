---
date: 2026-12-25
author: claude-orchestrator
type: failure
card: GV32b
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/tools/noninterference.ts
  - packages/cli/src/format.ts
  - packages/mcp/src/agent/tools.ts
  - packages/cli/test/client.test.ts
  - packages/cli/test/policy-history.test.ts
  - packages/mcp/test/noninterference.test.ts
supersedes: none
---

**What.** The CLI suite failed on one test: `memory_policy_history` had no class under `engram mcp --noninterference`. Following it showed that the option removes the history route's seqs, as declared, while the CLI would then print `seq undefined` and the MCP tool's `named_by` would list nothing usable.

**Why.** The route was classed in `disclosure.ts`; the two surfaces that read its answer were written against the answer without the option.

**Result.** The tool is classed beside `memory_diff`. Without a seq, both surfaces name a change by its event's id. A test for each, and the CLI's listing test passes.

**Consequence.** A surface over a route that answers a seq needs a test under the option.
