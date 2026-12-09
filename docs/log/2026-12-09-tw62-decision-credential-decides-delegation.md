---
date: 2026-12-09
author: claude-orchestrator
type: decision
card: TW62
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/app.ts
  - packages/server/src/attest.ts
  - packages/server/test/ask-person.test.ts
supersedes: none
---

**What.** With a credential, what core is told about delegation is now the key's own mark, as the attestation already was; the MCP header counts only without a credential (in process, under the waiver).

**Why.** The server tests' restatement found a person's own key sending the header made an act core treated as the agent's (a plan asked, the clause written) while it was attested `api_key`, against the card's "attested delegated".

**Result.** A person's own key with the header acts as the person; `engram mcp --server` already requires a delegate key for its authority client.

**Consequence.** Before card TW62 the same combination only narrowed what the person could do; now it changes nothing.
