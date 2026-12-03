---
date: 2026-12-03
author: claude-agent
type: change
card: CDEL
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/adapters/test/conformance/suite.ts
  - packages/adapters/test/conformance/broken.ts
  - packages/adapters/test/conformance/meta.test.ts
  - packages/adapters/test/conformance/registry.ts
supersedes: none
---

**What.** The conformance suite gains a group of seven conditional delete cases, and the meta-test five broken adapters that must fail them.

**Why.** AGENTS.md: the contract is the same for every store, and no case is marked adapter-specific.

**Result.** Every registered adapter (fake, fake with native validity, files, Letta, mcp-memory, Mem0) and the three sealing wrappers pass all seven; the fake without the method runs only the capability case (`make test-one T=packages/adapters/test/conformance/conformance.test.ts`). The meta-test passes 35 of 35: a store that deletes whatever the digest, says it deleted and keeps, compares and deletes in two steps, follows a foreign ref, or claims atomicity without the method each fails its named cases.

**Consequence.** A new adapter meets the cases on its first run.
