---
date: 2026-12-04
author: claude-agent
type: change
card: E8.20
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/tools/context.ts
  - packages/cli/src/tools/local.ts
  - packages/cli/src/tools/workspace.ts
  - packages/cli/test/tools.test.ts
supersedes: none
---

**What.** The CLI's operations that are not surfaces as tool handlers in `packages/cli/src/tools/`, not yet wired: doctor, discover, key create, list and revoke, operator key create and rotate, a signing key, log verify and checkpoint, audit export, verify and ropa, verify-receipt, hook install, import, the subject export and erase. Each checks its arguments against its schema and answers text plus a structured object.

**Why.** Card E8.20's Phase A: the handlers first, tested alone, so Phase B only registers them with card E8.18's `extraTools`.

**Result.** 24 tests on temporary homes, projects and logs: each happy path, a checkpoint, an audit report (own and whole log) and an erasure receipt each verified by the CLI's own verifier, path refusals, secrets never answered, and `--authority model`. Four mutants killed (see the PR).

**Consequence.** `engram_install` waits for card E8.19's installer.
