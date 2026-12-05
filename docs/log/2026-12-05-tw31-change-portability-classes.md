---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW31
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/portable.ts
  - packages/core/src/plane/export.ts
  - packages/cli/src/import/bundle.ts
  - packages/cli/src/commands.ts
  - packages/server/src/contract.ts
  - packages/mcp/src/agent/tools.ts
  - packages/cli/src/tui/screens/data.ts
  - docs/bundle.md
  - packages/cli/test/subject-export.test.ts
  - packages/cli/test/import-export.test.ts
  - packages/core/test/unit/portable.test.ts
  - "make test-one T=packages/cli/test/subject-export.test.ts"
supersedes: none
---

**What.** Card TW31: every bundle row carries a portability class (`provided`, `observed`, `inferred`, `external`, `adopted`) that core computes at export from the kind and the log's record of who made the content. `engram export --portable`, `POST /export`'s `portable`, `memory_export`'s `portable` and the terminal interface's toggle keep `provided` and `observed`. The bundle is version 2; an import reads 1 and 2 and never reads a class.

**Why.** Article 20 covers provided and observed data, not inferred.

**Result.** The acceptance tests pass. Pilot-run code edited: `packages/core/src/portable.ts`, `packages/core/src/plane/export.ts`, `packages/core/src/plane.ts`, `packages/core/src/index.ts`, `packages/server/src/contract.ts`, `packages/server/src/routes.ts`. Registered bytes: export is a read event that returns no item to a read, and `Plane.write`, `Plane.read` and the tag are unchanged; `make test-invariants` passed; only the unregistered `h1-crosswalk.json` and `h1-leakage.json` rows moved, each with its measurement entry.

**Consequence.** An older Engram refuses a version 2 bundle by its version.
