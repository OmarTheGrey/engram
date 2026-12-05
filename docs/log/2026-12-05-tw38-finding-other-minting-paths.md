---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW38
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/cli/src/tools/install.ts
  - packages/cli/test/mcp-cli-tools.test.ts
  - packages/server/src/keys.ts
  - docs/decisions/0062-cli-operations-through-mcp.md
supersedes: none
---

**What.** Card TW38 checked the other paths by which an agent session mints something.

**Why.** Does a key above the session have other paths?

**Result.** `engram_install` writes an entry for this session's own actor and authority; an argument naming another is invalid (`mcp-cli-tools.test.ts`); it writes no token. `engram_hook_install` adds guards only. `engram_signing_key_create` makes a key whose signatures nothing marks as an agent's; a verifier is safe only by pinning the operator's public key. The key file records no maker, so an import key an agent minted earlier writes `import` until it expires or is revoked. An agent with a shell can run `engram key create` as the same OS user, and one with shell or file-write access can delete `"delegate": true` from its key's record, which then writes `user` content; the hook guards the file by path only.

**Consequence.** Stated in ADR 0062's amendment; nothing else changed.
