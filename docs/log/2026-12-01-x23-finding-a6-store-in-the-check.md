---
date: 2026-12-01
author: claude-agent
type: finding
card: X23
chapter: evaluation
pillar: research
hypothesis: H4
evidence:
  - research/configs/h4-request-identity.json
  - packages/runner/src/stores.ts
  - docs/log/2026-11-25-gw-decision-identity-before-a6.md
supersedes: none
---

**What.** Card A6's store, the MCP reference memory server's JSONL file, is in the request-identity check from the start. The finding card X23 was to leave for A6 is therefore closed here.

**Why.** The 2026-11-25 plan put X23 in W11 and A6 in W12, and X23 was to leave A6 a finding to add `mcp-memory` once both had merged. ADR 0054 removed the wait, and A6 merged first.

**Result.** The runner's `STORES` now holds `files` and `mcp-memory`, each opened in a fresh temporary folder and removed by `closeStore`. No registered config names either store. The check compares files, Mem0, Letta and mcp-memory. A further store joins by one name in `stores.ts`, one in the config, and a `make fixtures` recording.

**Consequence.** Card A6 has nothing left to do for the check.
