---
date: 2026-12-13
author: claude-orchestrator
type: failure
card: GV1
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - docs/log/2026-12-13-gv1-measurement-leakage.md
supersedes: none
---

**What.** The leakage measurement entry listed `packages/mcp/test/leakage-agent-profile.test.ts` as evidence, though the row reads MCP's condition C7 suite and its MCP column stayed at 552.

**Why.** The entry listed every file the build touched for probes, not the files the config reads.

**Result.** Superseded by `2026-12-13-gv1-measurement-leakage-suites`, which names the four suites (finding 5).

**Consequence.** None beyond the fix.
