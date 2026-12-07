---
date: 2026-12-06
author: claude-orchestrator
type: decision
card: TW8
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/src/agent/tools.ts
  - packages/mcp/src/agent/profile.ts
  - packages/mcp/test/confirm.test.ts
supersedes: none
---

**What.** An answer the MCP client returns is recorded as stated (`asked: elicitation` in the reason), its act still `delegated`, and is never accepted when `confirmation.delegated` is absent: `twin_confirm` then does not ask, the plane refuses the delegated act, and the tool says the person confirms it on a surface of theirs, naming no command. Under the option the tool checks first, asks through form elicitation where the client declared it, and confirms only on an accept with the box ticked; a decline, a dismissal or an unticked box writes nothing; a client that cannot be asked confirms as the option allows.

**Why.** The client application produces the answer and a harness may automate it (ADR 0063 decision 5; note 2606.24322).

**Result.** Seven MCP tests pass, elicitation driven by a real SDK client.

**Consequence.** ADR XXXX decision 6.
