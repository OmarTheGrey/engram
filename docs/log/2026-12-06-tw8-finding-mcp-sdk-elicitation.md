---
date: 2026-12-06
author: claude-orchestrator
type: finding
card: TW8
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/mcp/package.json
  - packages/mcp/src/agent/profile.ts
  - packages/mcp/test/confirm.test.ts
supersedes: none
---

**What.** The pinned `@modelcontextprotocol/sdk` 1.32.1 offers `Server.elicitInput` in form and URL modes (protocol 2025-11-25), checked against the client's declared `elicitation` capability, and validates a form answer against the schema it sent. The Twin plan's entry for card TW8 says the pinned SDK has no call that asks the client for input; that was wrong.

**Why.** The card asked that the version be checked before building on it.

**Result.** `twin_confirm` asks the person through form elicitation under `confirmation.delegated: on`; a test drives it with a real SDK client that declares the capability and answers accept, decline, cancel or an unticked box.

**Consequence.** URL mode, which could send the person to the inspector's confirm action, is left for card TW10.
