---
date: 2026-12-23
author: claude-orchestrator
type: finding
card: GV5
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/core/src/plane/read.ts
  - packages/core/src/plane/text-index.ts
  - packages/cli/src/format.ts
  - packages/cli/src/registry.ts
  - packages/core/test/unit/plane/guard-candidates.test.ts
supersedes: none
---

**What.** The final review closed both round one findings; six points remain.

**Why.** (1) read.ts:447 states a fetch cut when only a retired item lies beyond the limit; `&& ordered[limit]?.active === true` fixes it, and card GV7's `complete` needs it. (2) The documents say the reason "ends" `; fetch cut at 1000`, but `; cut to <k> of <n>` follows it under the cap. (3) `valid_from` is compared as a string, wrong within one second ('.500Z' against 'Z'). (4) Under shred the CLI and the TUI's G screen print `term#<n>` raw, the help and the POST /guard contract omit it, and no MCP surface test covers it. (5) No test pins that candidates on an indexed plane never ask the index. (6) Lower-casing before the split makes the final sigma depend on context.

**Result.** Recorded at merge.

**Consequence.** A later Govern card takes (1) to (6).
