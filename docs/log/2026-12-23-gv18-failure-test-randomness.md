---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/mcp/test/agent.test.ts
  - packages/core/test/helpers/chain.ts
supersedes: none
---

**What.** The `memory_explain` test of a rolled-up read drew a fresh Ed25519 key and random salts, where the testing convention asks for injected seeds.

**Why.** The first fix pass wrote the test with node:crypto directly and did not reuse `test/helpers/chain.ts`, which already has a fixed signer and a seeded keeper.

**Result.** Fixed: the test, and the new pi, inspector and receipt tests, use `fixedSigner` and `seededKeeper`, imported across packages as the server's noninterference kit already does.

**Consequence.** None beyond the test.
