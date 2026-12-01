---
date: 2026-12-01
author: claude-agent
type: failure
card: E8.8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp.ts
  - packages/cli/test/mcp-server-source.test.ts
supersedes: none
---

**What.** Verification found (N1) that the `engram mcp --server` startup check failed open: an answer of GET /viewer with no `credential` field, which every server before this card gives, read as the waiver, so a user-sourced key passed.

**Why.** The generated client does not validate answers, and the check treated a missing field as false.

**Result.** The check now continues only on `credential` exactly false (the waiver) or true with a model-sourced credential; anything else is exit 2, saying the server predates the check and must be upgraded. A stub server answering without the field is refused; restoring the old test failed it.

**Consequence.** Against an old server, `engram mcp --server` refuses to start until that server is upgraded.
