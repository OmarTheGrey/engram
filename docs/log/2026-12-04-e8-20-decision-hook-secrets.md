---
date: 2026-12-04
author: claude-agent
type: decision
card: E8.20
chapter: design
pillar: plane
hypothesis: none
evidence:
  - packages/cli/src/secret-places.ts
  - packages/cli/src/hook.ts
  - packages/cli/test/hook.test.ts
  - packages/cli/test/hook-codex.test.ts
supersedes: none
---

**What.** The PreToolUse hook guards the folders the tools write keys to: `secrets/` beside the SQLite log and under `<home>/.engram`, and `<home>/.engram-keys`, each a protected root core's path and shell checks already handle, from one list the tools share (`secret-places.ts`).

**Why.** The coordinator's review addition 1: an agent must not read a key with a file or shell tool. The protected list is built in `packages/cli/src/hook.ts`, so the change is there; core's checks are unchanged.

**Result.** Claude Code's Read, Grep and Bash and Codex's shell and apply_patch are denied on those folders (tests); a mutant that drops them fails both files.

**Consequence.** Closes the finding of the same date.
