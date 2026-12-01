---
date: 2026-12-01
author: claude-agent
type: failure
card: E8.8
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - packages/cli/src/mcp.ts
  - packages/cli/test/review.test.ts
  - packages/server/src/auth.ts
supersedes: none
---

**What.** The review found a blocker (E8.8-3): with `engram mcp --review --server <url>` and a person's user-sourced ENGRAM_TOKEN, an agent's `memory_approve` was allowed, because a credentialed server replaces the sent `source: model` with the token's source (ADR 0042, bindActor).

**Why.** The model-source guarantee the approval tools rest on was tested in process only, and the docs claimed it for every launch.

**Result.** `engram mcp --review` is now refused (exit 2) with `--server` or ENGRAM_SERVER_URL, before anything connects; `review.test.ts` asserts both, and turning the check off failed it. The help, the AGENTS.md and CLAUDE.md mcp line and the decision entry now say in process only.

**Consequence.** In process, stdio or `--http`, the tools are unchanged; a finding names the same path for the writing tools.
