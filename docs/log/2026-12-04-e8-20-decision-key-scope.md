---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/local.ts
  - packages/server/src/keys.ts
supersedes: none
---

**What.** The key tools act only for the launch principal and its import actor: `engram_key_create` mints a key for the principal or `import:<principal>`, at the principal's own level and memberships, never another actor or wider; `engram_key_revoke` refuses another principal's key.

**Why.** On a served workspace the key file is where an actor's level and memberships are configured (ADR 0042), so a key minted with wider memberships would widen what the agent reads. A person's own terminal keeps the full command.

**Result.** Tests: a revoke of another principal's key is refused in its plan; created keys carry the principal's shape.

**Consequence.** An operator who wants an agent to mint keys for others uses the CLI.
