---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/core/src/portable.ts
  - packages/cli/src/commands.ts
supersedes: none
---

**What.** Import gets no new route: the import tool reads, decrypts and parses the file on this machine and writes each row through `POST /items`, exactly as `engram import` does (planImport and importRows, now exported from `packages/cli/src/commands.ts`).

**Why.** Since card E9.8 `POST /items` maps a write by an import-sourced actor as an imported row (core's servedImport: kind at most import, candidate, no grants, owner the importer), so import already works over a server; a second route would duplicate that mapping.

**Result.** One implementation for the command and the tool; the file stays on the caller's machine, where the agent's file is.

**Consequence.** Over a server with credentials the rows are written by `import:<principal>`, which needs that actor's own key (finding entry of the same date).
