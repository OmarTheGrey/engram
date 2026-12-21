---
date: 2026-12-14
author: claude-orchestrator
type: failure
card: GV31
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/tag/test/twin-answer.test.ts
  - packages/mcp/src/agent/tools.ts
  - packages/cli/src/mcp.ts
supersedes: none
---

**What.** To keep the memory tag from writing `filtered="undefined"` under the option, the fix pass first changed `packages/tag/src/tag.ts`; the tag package's test holds that file to a pinned sha256, the registered tag of condition C5, and failed.

**Why.** The tag is registered bytes: every pilot run's model sees it.

**Result.** `tag.ts` is the base's again, byte for byte. The MCP agent tools take the absent count's attribute out of the tag they give (`tagShown`); without the option a count is always answered and the tag is unchanged. `engram mcp --tools c7`, a registered condition, refuses `--noninterference`. The tag test passes (22 tests).

**Consequence.** Registered files are checked before they are edited.