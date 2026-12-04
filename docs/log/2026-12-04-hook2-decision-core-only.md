---
date: 2026-12-04
author: claude-agent
type: decision
card: HOOK2
chapter: design
pillar: plane
hypothesis: none
evidence:
  - docs/tasks/HOOK2.md
  - packages/core/src/no-bypass.ts
supersedes: none
---

**What.** Every rule is in core, the amendment is to ADR 0014, and no CLI or hook source changes; the new tests in packages/mcp only call the hook's existing decider.

**Why.** Rule 1, and card E8.20 edits `packages/cli/src/hook.ts` at the same time, so the two merge cleanly. Core's public exports are listed explicitly now, so the path helpers this card exports inside core (`canonical`, `within`) do not reach `@engram/core`'s index.

**Result.** `git diff origin/main --stat` names only core, `packages/mcp/test/hook2.test.ts` and docs.

**Consequence.** If wrong, nothing: the hooks call `shellBypass` as before.
