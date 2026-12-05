---
date: 2026-12-05
author: claude-orchestrator
type: change
card: TW31
chapter: implementation
pillar: twin
hypothesis: none
evidence:
  - packages/core/src/plane/origins.ts
  - packages/core/src/twin/profile.ts
  - packages/core/src/portable.ts
  - packages/cli/src/commands.ts
  - packages/server/src/contract.ts
  - packages/core/test/unit/portable.test.ts
  - packages/cli/test/subject-export.test.ts
  - docs/bundle.md
supersedes: none
---

**What.** Card TW31's review fix pass closes its seven findings. (1) The class takes the least trusted kind any save of the content recorded, so an agent's text re-saved by the person stays `inferred`. (2) One reading of the log, `contentOrigin` and `classOf` in `plane/origins.ts`, serves the export's class and card TW6's `standingOf`. (3) An import lowers a version 2 row by a ref mark. (4) Article 20(1)(a) stated. (5) `portability_reason` on every row, `--explain`, the frame fixture. (6) The change entry names `index.ts`. (7) These entries.

**Why.** The review found an agent's text could come out `provided`, and the two classifications could disagree.

**Result.** Probe, comparison and round-trip tests pass. Pilot-run code edited: `packages/core/src/plane/origins.ts`, `twin/profile.ts`, `portable.ts`, `plane/export.ts`, `plane.ts`, `index.ts`, the server's contract and routes. Registered bytes: `make test-invariants` passed; only the two support rows moved.

**Consequence.** Card TW6's standings changed on main, as below.
