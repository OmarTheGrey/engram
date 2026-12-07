---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW8
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/policy/confirm.ts
  - packages/server/src/routes.ts
  - docs/decisions/XXXX-the-person-confirms.md
supersedes: none
---

**What.** `/twin/confirm` and its check stand on the authority side of the route table, and core places the act itself: `confirmActs(policy)` is the content side unless `confirmation.delegated` is on, and card TW38's `actingSource` lowers a delegated content act to `model`, refused (`engram/confirm/delegated`). The surface passes `delegated` from the credential's mark or the MCP authority client's header, never the body.

**Why.** On the content side a delegate key's call would reach core already `model`, so the option could work only if core raised a model act to `user` on a surface's flag. Choosing the MCP tool's actor by the option would be policy outside core. This keeps one line, TW38's, read in core.

**Result.** Built; the delegation invariant's route test and generator 4 hold it.

**Consequence.** ADR XXXX, decision 3.
