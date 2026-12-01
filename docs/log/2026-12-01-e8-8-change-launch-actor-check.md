---
date: 2026-12-01
author: claude-agent
type: change
card: E8.8
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/mcp.ts
  - packages/cli/test/mcp-server-source.test.ts
supersedes: none
---

**What.** At startup, `engram mcp --server` also refuses (exit 2) when the credential's actor is not the launch actor (`--as`, or `--owner`'s person), naming both and how to match them (verification N2).

**Why.** The server refuses every call made as another actor than its credential's (ADR 0042), so such a session started and then answered 403 on every tool call.

**Result.** A stub answering ada's model credential refuses `--as person:omar`; the control (ada's own, and a waiver server) passes the check. Removing the comparison failed the test. Over authenticated `--http` there is no launch actor, so nothing is compared.

**Consequence.** A mismatch shows at launch, not on the first tool call.
