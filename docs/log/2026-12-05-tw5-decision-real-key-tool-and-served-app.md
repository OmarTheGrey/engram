---
date: 2026-12-05
author: claude-orchestrator
type: decision
card: TW5
chapter: design
pillar: twin
hypothesis: none
evidence:
  - packages/core/test/property/delegation.test.ts
  - packages/cli/src/tools/local.ts
  - packages/server/src/auth.ts
supersedes: none
---

**What.** The delegation invariant's agent keys are minted by the real key tool (`engram_key_create` under delegated authority, once per file in a temporary home) and used over the served app with a key file; the core property file reaches `packages/cli` and `packages/server` by relative path, as a test only.

**Why.** Card TW38 has two halves, the tool's refusal of import keys and the server's binding of a delegate key's content acts to `model`; a model of keys through core's `actingSource` alone would pass with either half reverted.

**Result.** Reverting either half fails the property. Rejected: a second file in `packages/cli/test`, which splits one invariant across two projects and two commands; adding `@engram/server` to core's dependencies, a cycle.

**Consequence.** Core's property suite now loads the CLI's tool module and the server's app; no pi package is imported.
