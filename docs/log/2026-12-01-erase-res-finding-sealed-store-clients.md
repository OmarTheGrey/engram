---
date: 2026-12-01
author: claude-agent
type: finding
card: ERASE-RES
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/adapters/src/sealing.ts
  - docs/decisions/0051-crypto-shredded-erasure.md
supersedes: none
---

**What.** A sealed store's person scopes are ciphertext to the store's own clients: Letta's agent reading its memory files and index, Claude Code reading the files folder, Mem0's own search.

**Why.** Sealing is what makes the shred reach every copy; the same bytes are what those clients read.

**Result.** Only the plane reads a sealed person scope. Under redaction, the default, nothing changes for them.

**Consequence.** A deployment that wants both needs the client to read through the plane (the MCP server, the pi extension).
