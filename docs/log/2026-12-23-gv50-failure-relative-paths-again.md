---
date: 2026-12-23
author: claude-orchestrator
type: failure
card: GV50
chapter: implementation
pillar: govern
hypothesis: none
evidence:
  - AGENTS.md
  - packages/core/src/plane/offboard.ts
  - packages/core/src/plane/person-acts.ts
supersedes: none
---

**What.** In the review's fix pass, PowerShell's `[IO.File]` with relative paths again resolved against the main checkout and wrote three edits there (AGENTS.md, CLAUDE.md and an import line in `offboard.ts`); restored with `git checkout`, the main checkout left clean. A `Set-Content -Encoding utf8` also wrote a byte order mark into `plane/person-acts.ts`, stripped before any commit.

**Why.** The earlier failure entry's lesson was not applied to one-line edits.

**Result.** Every later edit used absolute paths or the Edit tool.

**Consequence.** Absolute paths for every `[IO.File]` call.
