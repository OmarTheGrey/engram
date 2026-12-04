---
date: 2026-12-04
author: claude-agent
type: finding
card: E8.18
chapter: limitations
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/agent-fixes.test.ts
  - docs/decisions/0046-replay-validation-source.md
supersedes: none
---

**What.** Review finding 2: under delegation the agent can admit a procedure on a replay it presents, and core's refusal discloses the hash a replay must name.

**Why.** A person may present a replay (ADR 0046) and the agent acts as the person. Under the orchestrator's decision on the review of 2026-12-04 it stays possible, behind a token.

**Result.** memory_procedure_check and memory_procedure_admit plan the item, version, task and seed counts, content hash and that the record is trusted from its presenter; attested delegated; ADR 0046's amendment corrected (the stdio caller is a model under delegation, not the operator). Tested on a valid replay; fails with the admit plan removed.

**Consequence.** The hash disclosure in core's refusal is a backlog row (outside this card).
