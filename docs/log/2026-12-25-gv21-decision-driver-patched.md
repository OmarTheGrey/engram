---
date: 2026-12-25
author: claude-orchestrator
type: decision
card: GV21
chapter: design
pillar: plane
hypothesis: none
evidence:
  - patches/postgres@3.4.9.patch
  - pnpm-workspace.yaml
  - docs/absorbed.md
  - docs/decisions/0024-db-backends-synchronous-contract.md
supersedes: none
---

**What.** The Postgres driver is patched, through pnpm's `patchedDependencies`, in one condition: an unnamed statement is not described first. Not taken: a vendored copy of the driver, another driver, and setting the query object's own parameters from outside, which works without a patch.

**Why.** The patch is the whole difference, reviewed in one screen, and `pnpm install` fails when the version moves under it. A vendored copy would be a driver to maintain. The outside route relies on internals nothing pins, and loses the types bound to bigint and binary values.

**Result.** The Db contract passes on the patched driver, and integers, bigints, fractions, text, bytes, nulls, booleans and times bind and read back as before. The licence, the Unlicense, was read at the commit.

**Consequence.** Every checkout runs `pnpm install` after this merges. A published build of core must bundle the patched driver.
