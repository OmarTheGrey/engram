---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/operator-key.ts
  - packages/cli/test/mcp-cli-tools.test.ts
supersedes: none
---

**What.** `engram operator-key rotate` opens its log through `attestingDb`, as every surface's workspace does, and the rotation tool runs the command inside `asAuthority`, so the rotation's event is attested as the delegate's.

**Why.** The rotation is the one act of a local tool that appends an event; ADR 0060 requires a delegated act be told apart from a person's.

**Result.** A test through the MCP client finds the rotation's attestation row with method delegated; at a terminal there is no attestation context, so the command writes none, as before.

**Consequence.** Any later local tool that appends an event needs the same handle.
