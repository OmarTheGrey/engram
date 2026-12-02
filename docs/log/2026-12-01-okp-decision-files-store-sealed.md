---
date: 2026-12-01
author: claude-agent
type: decision
card: OKP
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/server/src/workspace.ts
supersedes: none
---

**What.** The opener wraps the files store in card E9.13's sealing wrapper under shred or when a key is named, built on the log's handle at first use.

**Why.** Without it a surface under shred writes the files store in plaintext, and a redacting surface given the key would adopt sealed records as content.

**Result.** Mem0, Letta and the MCP memory file stay unsealed, as ADR 0051's amendment, item 6, says.

**Consequence.** Nothing.
