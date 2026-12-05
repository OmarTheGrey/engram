---
date: 2026-12-05
author: claude-orchestrator
type: finding
card: TW1
chapter: limitations
pillar: twin
hypothesis: none
evidence:
  - packages/cli/test/twin-import-source.test.ts
  - docs/decisions/0062-cli-operations-through-mcp.md
supersedes: none
---

**What.** The independent review of card TW1 confirmed a second path by which an agent's text can reach another person, outside the import fix.

**Why.** Card TW1 closes the path through `memory_import`; the review asked what else under delegated authority gives content a trusted source.

**Result.** Under delegated authority the key create tool mints a key of source `user` (marked delegate) or, for the import actor, `import`. A server with credentials records a content write made with that key as `user` or `import`, since the key's source is the one it trusts (ADR 0042). An agent session with file or shell tools can read the secret's file, write with the key, then complete the owner's acceptance, a grant and the other person's read. The MCP session's own tools never use such a key.

**Consequence.** Not changed here; left to card TW38.
