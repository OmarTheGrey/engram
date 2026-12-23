---
date: 2026-12-23
author: claude-orchestrator
type: change
card: GV18
chapter: implementation
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/secret-places.ts
  - packages/cli/src/tools/local.ts
  - packages/cli/test/tools.test.ts
  - packages/cli/test/hook.test.ts
  - packages/cli/test/hook-codex.test.ts
supersedes: none
---

**What.** Fifth review fix. `cuts/` joins the protected output folders, so the Claude Code and Codex hooks guard it; the rollup and seal tools refuse an `out` outside it. The skill's rollup prose, AGENTS.md and CLAUDE.md, the architecture page and ADR 0062's amendment say so. Rebased over GV5; GV18's migration is 17.

**Why.** The cut file finding of this date.

**Result.** Red first: the tool test (project folder refused, both hooks deny a Read, a `zstd -dc`, a `cat` and a `cp` of the answered path, a project file let through) and the hook tests' cuts cases. Pilot-run code edited: none. Registered bytes: presets and core untouched by the fix; the rebase moved only the migration id.

**Consequence.** An agent reaches a cut's contents only through `engram_log_verify`.